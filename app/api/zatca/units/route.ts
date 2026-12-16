import { NextRequest, NextResponse } from 'next/server';
import {
  assertBranchAccess,
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
} from '@/lib/auth';
import {
  generateBranchCsr,
  getBranchZatcaStatus,
  requestBranchComplianceCsid,
  requestBranchProductionCsid,
  saveBranchEgsInfo,
} from '@/lib/zatca/ZatcaBranchService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const statuses = await Promise.all(
      scope.branchFilterIds.map((bid) => getBranchZatcaStatus(bid))
    );
    return NextResponse.json(statuses);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const body = await request.json();
    const branchId = parseInt(body.branchId, 10);
    if (Number.isNaN(branchId)) {
      return NextResponse.json({ error: 'معرف الفرع (branchId) مطلوب.' }, { status: 400 });
    }
    assertBranchAccess(scope, branchId);

    const { action, payload } = body;

    if (action === 'save_info') {
      await saveBranchEgsInfo(branchId, payload || {});
    } else if (action === 'generate_csr') {
      await generateBranchCsr(branchId);
    } else if (action === 'get_compliance_csid') {
      await requestBranchComplianceCsid(branchId, payload?.otp);
    } else if (action === 'get_production_csid') {
      await requestBranchProductionCsid(branchId);
    } else {
      return NextResponse.json({ error: 'إجراء غير معروف.' }, { status: 400 });
    }

    await logAudit(
      (await import('@/lib/prisma')).prisma,
      {
        userId: scope.userId,
        branchId,
        action: `ZATCA_${String(action).toUpperCase()}`,
        entity: 'ZatcaEgsUnit',
        entityId: branchId,
        ipAddress: scope.ipAddress,
      }
    );

    const updatedStatus = await getBranchZatcaStatus(branchId);
    return NextResponse.json({ success: true, unit: updatedStatus });
  } catch (error) {
    return handleApiError(error);
  }
}
