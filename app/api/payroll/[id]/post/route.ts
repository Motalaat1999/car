import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postPayrollRun } from '@/lib/accounting/ErpAccountingService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const { id } = await context.params;
    const payrollRunId = parseInt(id, 10);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.payrollRun.findFirst({
        where: { id: payrollRunId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('مسير الرواتب غير موجود.');

      const res = await postPayrollRun(tx, {
        branchId: existing.branchId,
        payrollRunId,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'POST_PAYROLL_RUN',
        entity: 'PayrollRun',
        entityId: payrollRunId,
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
