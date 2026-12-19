import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postInvoicePayment } from '@/lib/accounting/AccountingService';

const recordPaymentSchema = z.object({
  amount: z.coerce.number().positive(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'POS']).optional().default('CASH'),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const { id } = await context.params;
    const invoiceId = parseInt(id, 10);
    const body = recordPaymentSchema.parse(await request.json());

    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) {
      return NextResponse.json({ error: 'الفاتورة غير موجودة.' }, { status: 404 });
    }
    assertBranchAccess(scope, invoice.branchId);

    const res = await prisma.$transaction(async (tx) => {
      const paymentRes = await postInvoicePayment(tx, {
        branchId: invoice.branchId,
        invoiceId,
        amount: body.amount,
        paymentMethod: body.paymentMethod,
        cashAccountId: body.cashAccountId ?? null,
        notes: body.notes ?? undefined,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: invoice.branchId,
        action: 'RECORD_INVOICE_PAYMENT',
        entity: 'InvoicePayment',
        entityId: paymentRes.payment.id,
        after: { invoiceId, amount: paymentRes.payment.amount.toString() },
        ipAddress: scope.ipAddress,
      });

      return paymentRes;
    });

    return NextResponse.json(res, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
