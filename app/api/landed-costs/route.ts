import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createShipmentSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  shipmentNumber: z.string().trim().min(2).max(60),
  shippingCost: z.coerce.number().min(0).default(0),
  insuranceCost: z.coerce.number().min(0).default(0),
  customsDuty: z.coerce.number().min(0).default(0),
  clearanceFees: z.coerce.number().min(0).default(0),
  allocationBasis: z.enum(['BY_VALUE', 'EQUAL']).default('BY_VALUE'),
  vehicleIds: z.array(z.coerce.number().int().positive()).min(1),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const shipments = await prisma.landedCostShipment.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(shipments);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createShipmentSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const shipment = await prisma.landedCostShipment.create({
      data: {
        branchId,
        shipmentNumber: body.shipmentNumber.toUpperCase(),
        shippingCost: toPrismaDecimal(body.shippingCost),
        insuranceCost: toPrismaDecimal(body.insuranceCost),
        customsDuty: toPrismaDecimal(body.customsDuty),
        clearanceFees: toPrismaDecimal(body.clearanceFees),
        allocationBasis: body.allocationBasis,
        vehicleIdsJson: JSON.stringify(body.vehicleIds),
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_LANDED_COST_SHIPMENT',
      entity: 'LandedCostShipment',
      entityId: shipment.id,
      after: { shipmentNumber: shipment.shipmentNumber },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(shipment, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
