import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postOperatingExpense } from '@/lib/accounting/ErpAccountingService';

const createOpExSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  accountCode: z.string().trim().min(4).max(10).optional().default('5102'),
  supplierId: z.coerce.number().int().positive().optional().nullable(),
  description: z.string().trim().min(2).max(400),
  amount: z.coerce.number().positive(),
  vatAmount: z.coerce.number().min(0).optional().default(0),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'CREDIT', 'CUSTODY']),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  custodyId: z.coerce.number().int().positive().optional().nullable(),
  costCenterId: z.coerce.number().int().positive().optional().nullable(),
  expenseDate: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const expenses = await prisma.operatingExpense.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { expenseDate: 'desc' },
    });
    return NextResponse.json(expenses);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createOpExSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postOperatingExpense(tx, {
        branchId,
        accountCode: body.accountCode,
        supplierId: body.supplierId ?? null,
        description: body.description,
        amount: body.amount,
        vatAmount: body.vatAmount,
        paymentMethod: body.paymentMethod,
        cashAccountId: body.cashAccountId ?? null,
        custodyId: body.custodyId ?? null,
        costCenterId: body.costCenterId ?? null,
        expenseDate: body.expenseDate ? new Date(body.expenseDate) : new Date(),
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_OPERATING_EXPENSE',
        entity: 'OperatingExpense',
        entityId: res.expense.id,
        after: { totalAmount: res.expense.totalAmount.toString(), accountCode: body.accountCode },
        ipAddress: scope.ipAddress,
      });

      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
