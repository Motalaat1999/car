import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postPostDatedCheck } from '@/lib/accounting/ErpAccountingService';

const createCheckSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  direction: z.enum(['RECEIVABLE', 'PAYABLE']),
  checkNumber: z.string().trim().min(2).max(60),
  bankName: z.string().trim().min(2).max(120),
  dueDate: z.string().min(4),
  amount: z.coerce.number().positive(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  supplierId: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const checks = await prisma.postDatedCheck.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        customer: { select: { id: true, name: true } },
        supplier: { select: { id: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    });
    return NextResponse.json(checks);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createCheckSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postPostDatedCheck(tx, {
        branchId,
        direction: body.direction,
        checkNumber: body.checkNumber,
        bankName: body.bankName,
        dueDate: new Date(body.dueDate),
        amount: body.amount,
        customerId: body.customerId ?? null,
        supplierId: body.supplierId ?? null,
        createdById: scope.userId,
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_PDC',
        entity: 'PostDatedCheck',
        entityId: res.check.id,
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
