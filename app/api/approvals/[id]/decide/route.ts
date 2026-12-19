import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const decideSchema = z.object({
  decision: z.enum(['APPROVED', 'REJECTED']),
  decisionNote: z.string().max(400).optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER']);
    const { id } = await context.params;
    const reqId = parseInt(id, 10);
    const body = decideSchema.parse(await request.json());

    const existing = await prisma.approvalRequest.findFirst({
      where: { id: reqId, branchId: { in: scope.branchFilterIds } },
    });
    if (!existing) return NextResponse.json({ error: 'طلب الموافقة غير موجود.' }, { status: 404 });
    if (existing.status !== 'PENDING') {
      return NextResponse.json({ error: 'تم البت في هذا الطلب مسبقاً.' }, { status: 400 });
    }

    const updated = await prisma.approvalRequest.update({
      where: { id: reqId },
      data: {
        status: body.decision,
        decisionNote: body.decisionNote ?? null,
        approverId: scope.userId,
        decidedAt: new Date(),
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId: existing.branchId,
      action: `APPROVAL_${body.decision}`,
      entity: 'ApprovalRequest',
      entityId: reqId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
