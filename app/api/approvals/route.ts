import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createApprovalSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  actionType: z.enum(['HIGH_DISCOUNT', 'JOURNAL_REVERSAL', 'DEPOSIT_REFUND', 'LARGE_PO', 'LARGE_VOUCHER']),
  entityType: z.string().trim().min(2).max(60),
  entityId: z.coerce.number().int().positive(),
  payloadJson: z.string().min(2),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const status = request.nextUrl.searchParams.get('status');
    const items = await prisma.approvalRequest.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(status && status !== 'ALL' ? { status } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createApprovalSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    const branchId = scope.activeBranchId as number;
    const created = await prisma.approvalRequest.create({
      data: {
        branchId,
        actionType: body.actionType,
        entityType: body.entityType,
        entityId: body.entityId,
        payloadJson: body.payloadJson,
        requestedBy: scope.userId,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_APPROVAL_REQUEST',
      entity: 'ApprovalRequest',
      entityId: created.id,
      after: { actionType: created.actionType, entityType: created.entityType, entityId: created.entityId },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
