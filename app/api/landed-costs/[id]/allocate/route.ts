import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { allocateLandedCost } from '@/lib/accounting/ErpAccountingService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const { id } = await context.params;
    const shipmentId = parseInt(id, 10);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.landedCostShipment.findFirst({
        where: { id: shipmentId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('الشحنة غير موجودة.');

      const res = await allocateLandedCost(tx, {
        branchId: existing.branchId,
        shipmentId,
        createdById: scope.userId,
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'ALLOCATE_LANDED_COST',
        entity: 'LandedCostShipment',
        entityId: shipmentId,
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
