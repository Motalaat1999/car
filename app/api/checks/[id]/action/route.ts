import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { clearOrBounceCheck } from '@/lib/accounting/ErpAccountingService';

const actionSchema = z.object({ action: z.enum(['CLEAR', 'BOUNCE']) });

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const { id } = await context.params;
    const checkId = parseInt(id, 10);
    const body = actionSchema.parse(await request.json());

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.postDatedCheck.findFirst({
        where: { id: checkId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('الشيك غير موجود.');

      const res = await clearOrBounceCheck(tx, {
        branchId: existing.branchId,
        checkId,
        action: body.action,
        createdById: scope.userId,
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: `PDC_${body.action}`,
        entity: 'PostDatedCheck',
        entityId: checkId,
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
