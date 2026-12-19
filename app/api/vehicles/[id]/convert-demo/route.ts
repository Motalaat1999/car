import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { dispatchWebhookEvent } from '@/lib/webhooks/dispatcher';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.vehicle.findFirst({
        where: { id: vehicleId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('السيارة غير موجودة.');

      const res = await tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          condition: 'USED',
          status: 'AVAILABLE',
          notes: existing.notes
            ? `${existing.notes}\nتم تحويل سيارة العرض (DEMO) إلى مخزون مستعمل.`
            : 'تم تحويل سيارة العرض (DEMO) إلى مخزون مستعمل.',
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'CONVERT_DEMO_TO_USED',
        entity: 'Vehicle',
        entityId: vehicleId,
        before: { condition: existing.condition, status: existing.status },
        after: { condition: res.condition, status: res.status },
        ipAddress: scope.ipAddress,
      });

      return res;
    });

    void dispatchWebhookEvent('vehicle.published', {
      vehicleId: updated.id,
      vin: updated.vin,
      make: updated.make,
      model: updated.model,
      year: updated.year,
      branchId: updated.branchId,
      convertedFromDemo: true,
    }).catch(() => {});

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
