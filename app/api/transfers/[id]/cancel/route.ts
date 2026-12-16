import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { BranchTransferService } from '@/lib/transfers/BranchTransferService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const { id } = await context.params;
    const transferId = parseInt(id, 10);
    const body = await request.json().catch(() => ({}));

    const cancelled = await BranchTransferService.cancelTransfer({
      transferId,
      allowedBranchIds: scope.allowedBranchIds,
      reason: body.reason || 'إلغاء بطلب المستخدم',
      userId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(cancelled);
  } catch (error) {
    return handleApiError(error);
  }
}
