import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { BranchTransferService } from '@/lib/transfers/BranchTransferService';

const cancelTransferSchema = z.object({
  reason: z.string().trim().max(400).optional().default('إلغاء بطلب المستخدم'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const { id } = await context.params;
    const transferId = parseInt(id, 10);
    const body = cancelTransferSchema.parse(await request.json().catch(() => ({})));

    const cancelled = await BranchTransferService.cancelTransfer({
      transferId,
      allowedBranchIds: scope.allowedBranchIds,
      reason: body.reason,
      userId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(cancelled);
  } catch (error) {
    return handleApiError(error);
  }
}
