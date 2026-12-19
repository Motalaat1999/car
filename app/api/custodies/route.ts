import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postCustodyClose, postCustodyIssue } from '@/lib/accounting/ErpAccountingService';

const issueSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  employeeUserId: z.coerce.number().int().positive(),
  cashAccountId: z.coerce.number().int().positive(),
  amount: z.coerce.number().positive(),
  notes: z.string().max(400).optional().nullable(),
});

const closeSchema = z.object({
  custodyId: z.coerce.number().int().positive(),
  returnAmount: z.coerce.number().min(0),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const items = await prisma.pettyCashCustody.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: { branch: { select: { id: true, code: true, nameAr: true } } },
      orderBy: { issuedAt: 'desc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = issueSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postCustodyIssue(tx, {
        branchId,
        employeeUserId: body.employeeUserId,
        cashAccountId: body.cashAccountId,
        amount: body.amount,
        notes: body.notes ?? null,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'ISSUE_CUSTODY',
        entity: 'PettyCashCustody',
        entityId: res.custody.id,
        after: { issuedAmount: res.custody.issuedAmount.toString() },
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = closeSchema.parse(await request.json());
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.pettyCashCustody.findFirst({
        where: { id: body.custodyId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('العهدة غير موجودة.');

      const res = await postCustodyClose(tx, {
        branchId: existing.branchId,
        custodyId: existing.id,
        returnAmount: body.returnAmount,
        cashAccountId: body.cashAccountId ?? null,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'SETTLE_CUSTODY',
        entity: 'PettyCashCustody',
        entityId: existing.id,
        after: { status: res.custody.status, returnedAmount: res.custody.returnedAmount.toString() },
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
