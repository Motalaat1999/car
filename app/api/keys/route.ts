import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const checkoutSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  vehicleId: z.coerce.number().int().positive(),
  keyType: z.enum(['PRIMARY_KEY', 'SPARE_KEY', 'TEST_PLATE']).default('PRIMARY_KEY'),
  holderName: z.string().trim().min(2).max(120),
  purpose: z.enum(['VIEWING', 'TEST_DRIVE', 'MAINTENANCE', 'DELIVERY']).default('VIEWING'),
  notes: z.string().max(400).optional().nullable(),
});

const returnSchema = z.object({ id: z.coerce.number().int().positive() });

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const logs = await prisma.keyCustodyLog.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: { vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } } },
      orderBy: { checkedOutAt: 'desc' },
    });
    return NextResponse.json(logs);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = checkoutSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'SALES_REP']);
    const branchId = scope.activeBranchId as number;
    const log = await prisma.keyCustodyLog.create({
      data: {
        branchId,
        vehicleId: body.vehicleId,
        keyType: body.keyType,
        holderName: body.holderName,
        holderUserId: scope.userId,
        purpose: body.purpose,
        notes: body.notes ?? null,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CHECKOUT_VEHICLE_KEY',
      entity: 'KeyCustodyLog',
      entityId: log.id,
      after: { vehicleId: body.vehicleId, keyType: body.keyType, holderName: body.holderName },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(log, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'SALES_REP']);
    const body = returnSchema.parse(await request.json());
    const updated = await prisma.keyCustodyLog.update({
      where: { id: body.id },
      data: { returnedAt: new Date() },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId: updated.branchId,
      action: 'RETURN_VEHICLE_KEY',
      entity: 'KeyCustodyLog',
      entityId: updated.id,
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
