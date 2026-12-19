import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { analyzeInventoryIntelligence } from '@/lib/analytics/InventoryIntelligenceService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const report = await analyzeInventoryIntelligence(scope.branchFilterIds);
    return NextResponse.json(report);
  } catch (error) {
    return handleApiError(error);
  }
}
