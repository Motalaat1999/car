import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { processPendingZatcaQueue } from '@/lib/zatca/ZatcaQueueService';

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const result = await processPendingZatcaQueue(scope.branchFilterIds);
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
