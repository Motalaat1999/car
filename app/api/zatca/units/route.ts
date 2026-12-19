import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  assertBranchAccess,
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
} from '@/lib/auth';

const zatcaUnitActionSchema = z.object({
  branchId: z.coerce.number().int().positive(),
  action: z.enum(['save_info', 'generate_csr', 'get_compliance_csid', 'get_production_csid']),
  payload: z.record(z.string(), z.unknown()).optional(),
});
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

    const body = zatcaUnitActionSchema.parse(await request.json());
    const branchId = body.branchId;
    assertBranchAccess(scope, branchId);

    const { action, payload } = body;

    if (action === 'save_info') {
      await saveBranchEgsInfo(branchId, (payload || {}) as Parameters<typeof saveBranchEgsInfo>[1]);
    } else if (action === 'generate_csr') {
      await generateBranchCsr(branchId);
    } else if (action === 'get_compliance_csid') {
      await requestBranchComplianceCsid(branchId, typeof payload?.otp === 'string' ? payload.otp : '');
    } else if (action === 'get_production_csid') {
      await requestBranchProductionCsid(branchId);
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
