import { NextRequest, NextResponse } from 'next/server';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { ReportService } from '@/lib/reports/ReportService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const sp = request.nextUrl.searchParams;
    const accountId = parseInt(sp.get('accountId') || '', 10);
    if (Number.isNaN(accountId)) {
      return NextResponse.json({ error: 'معرف الحساب (accountId) مطلوب.' }, { status: 400 });
    }

    const now = new Date();
    const startDate = sp.get('startDate')
      ? new Date(sp.get('startDate')!)
      : new Date(now.getFullYear(), 0, 1);
    startDate.setHours(0, 0, 0, 0);

    const endDate = sp.get('endDate') ? new Date(sp.get('endDate')!) : new Date();
    endDate.setHours(23, 59, 59, 999);

    const searchQuery = (sp.get('searchQuery') || '').trim() || undefined;

    const ledger = await ReportService.getAccountLedger({
      accountId,
      branchFilterIds: scope.branchFilterIds,
      startDate,
      endDate,
      searchQuery,
    });

    return NextResponse.json(ledger);
  } catch (error) {
    return handleApiError(error);
  }
}
