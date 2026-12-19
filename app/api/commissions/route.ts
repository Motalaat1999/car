import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { adjustCashAccountBalance, postJournalEntry } from '@/lib/accounting/AccountingService';
import { Acc, type AccountCode } from '@/lib/accounting/constants';
import { toDec } from '@/lib/money';

const payCommissionSchema = z.object({
  commissionId: z.coerce.number().int().positive(),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER']).optional().default('CASH'),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const commissions = await prisma.salesCommission.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(scope.effectiveRole === 'SALES_REP' ? { salesRepId: scope.userId } : {}),
      },
      include: {
        branch: { select: { nameAr: true, code: true } },
        salesRep: { select: { id: true, name: true, email: true } },
        invoice: { select: { id: true, invoiceNumber: true, issueDate: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(commissions);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const body = payCommissionSchema.parse(await request.json());
    const id = body.commissionId;

    const commission = await prisma.salesCommission.findUnique({
      where: { id },
      include: { invoice: true, salesRep: true },
    });
    if (!commission) throw new Error('سجل العمولة غير موجود.');
    assertBranchAccess(scope, commission.branchId);
    if (commission.status === 'PAID') throw new Error('تم صرف هذه العمولة مسبقاً.');

    const updated = await prisma.$transaction(async (tx) => {
      const amount = toDec(commission.commissionAmount);
      let creditAccount: AccountCode = Acc.Cash;
      if (body.cashAccountId) {
        const res = await adjustCashAccountBalance(
          tx,
          body.cashAccountId,
          commission.branchId,
          amount.negated()
        );
        creditAccount = res.accountCode;
      } else if (body.paymentMethod === 'BANK_TRANSFER') {
        creditAccount = Acc.Bank;
      }

      const journal = await postJournalEntry(tx, {
        branchId: commission.branchId,
        sourceType: 'PAYMENT',
        sourceId: commission.id,
        reference: `PAY-COMM-${commission.invoice.invoiceNumber}`,
        description: `صرف عمولة مبيعات للمندوب ${commission.salesRep.name}`,
        lines: [
          {
            accountCode: Acc.AccruedCommissions,
            debit: amount,
            vehicleId: commission.vehicleId,
            description: `سداد عمولة مستحقة - ${commission.invoice.invoiceNumber}`,
          },
          {
            accountCode: creditAccount,
            credit: amount,
            vehicleId: commission.vehicleId,
            description: `صرف عمولة - ${commission.salesRep.name}`,
          },
        ],
        createdById: scope.userId,
      });

      const paid = await tx.salesCommission.update({
        where: { id: commission.id },
        data: { status: 'PAID', paidAt: new Date(), journalEntryId: journal.id },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: commission.branchId,
        action: 'PAY_COMMISSION',
        entity: 'SalesCommission',
        entityId: commission.id,
        after: { status: 'PAID', amount: amount.toFixed(2) },
        ipAddress: scope.ipAddress,
      });

      return paid;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
