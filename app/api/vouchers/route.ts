import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postVoucher } from '@/lib/accounting/ErpAccountingService';

const createVoucherSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  type: z.enum(['RECEIPT', 'PAYMENT']),
  partyType: z.enum(['CUSTOMER', 'SUPPLIER', 'EMPLOYEE', 'OTHER']),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  supplierId: z.coerce.number().int().positive().optional().nullable(),
  cashAccountId: z.coerce.number().int().positive(),
  contraAccount: z.string().trim().min(4).max(10),
  amount: z.coerce.number().positive(),
  description: z.string().trim().min(2).max(400),
  voucherDate: z.string().optional(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const type = request.nextUrl.searchParams.get('type');

    const vouchers = await prisma.voucher.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(type === 'RECEIPT' || type === 'PAYMENT' ? { type } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        customer: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { voucherDate: 'desc' },
    });
    return NextResponse.json(vouchers);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createVoucherSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postVoucher(tx, {
        branchId,
        type: body.type,
        partyType: body.partyType,
        customerId: body.customerId ?? null,
        supplierId: body.supplierId ?? null,
        cashAccountId: body.cashAccountId,
        contraAccount: body.contraAccount,
        amount: body.amount,
        description: body.description,
        voucherDate: body.voucherDate ? new Date(body.voucherDate) : new Date(),
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: `CREATE_VOUCHER_${body.type}`,
        entity: 'Voucher',
        entityId: res.voucher.id,
        after: { voucherNumber: res.voucher.voucherNumber, amount: res.voucher.amount.toString() },
        ipAddress: scope.ipAddress,
      });

      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
