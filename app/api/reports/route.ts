import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { ReportService, type ReportMode } from '@/lib/reports/ReportService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const sp = request.nextUrl.searchParams;

    const rawMode = (sp.get('mode') || '') as ReportMode;
    let mode: ReportMode =
      rawMode === 'BRANCH_COMPARISON' || rawMode === 'SINGLE_BRANCH' || rawMode === 'ALL_CONSOLIDATED'
        ? rawMode
        : scope.activeBranchId === 'ALL'
        ? 'ALL_CONSOLIDATED'
        : 'SINGLE_BRANCH';

    if (mode !== 'SINGLE_BRANCH' && !scope.isSuperAdmin && scope.allowedBranchIds.length <= 1) {
      mode = 'SINGLE_BRANCH';
    }

    const now = new Date();
    const startDate = sp.get('startDate')
      ? new Date(sp.get('startDate')!)
      : new Date(now.getFullYear(), 0, 1);
    startDate.setHours(0, 0, 0, 0);

    const endDate = sp.get('endDate') ? new Date(sp.get('endDate')!) : new Date();
    endDate.setHours(23, 59, 59, 999);

    const asOfDate = sp.get('asOfDate') ? new Date(sp.get('asOfDate')!) : new Date(endDate);
    asOfDate.setHours(23, 59, 59, 999);

    const reportScope = sp.get('scope') || 'all'; // 'statements' | 'specialized' | 'all'

    if (reportScope === 'statements') {
      const statements = await ReportService.generateFinancialStatements({
        mode,
        branchFilterIds: scope.branchFilterIds,
        startDate,
        endDate,
        asOfDate,
        role: scope.effectiveRole,
      });
      return NextResponse.json(statements);
    }

    if (reportScope === 'specialized') {
      const specialized = await ReportService.getSpecializedReports({
        branchFilterIds: scope.branchFilterIds,
        startDate,
        endDate,
        role: scope.effectiveRole,
      });
      return NextResponse.json(specialized);
    }

    const [statements, specialized] = await Promise.all([
      ReportService.generateFinancialStatements({
        mode,
        branchFilterIds: scope.branchFilterIds,
        startDate,
        endDate,
        asOfDate,
        role: scope.effectiveRole,
      }),
      ReportService.getSpecializedReports({
        branchFilterIds: scope.branchFilterIds,
        startDate,
        endDate,
        role: scope.effectiveRole,
      }),
    ]);

    return NextResponse.json({
      ...statements,
      specialized,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
