import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import {
  assertBranchAccess,
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
  sanitizeInvoiceForRole,
  sanitizeVehicleForRole,
} from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const patchVehicleSchema = z.object({
  plateNumber: z.string().trim().max(30).optional().nullable(),
  color: z.string().trim().min(1).max(60).optional(),
  mileage: z.coerce.number().int().min(0).optional(),
  suggestedSalePrice: z.union([z.coerce.number().min(0), z.literal(''), z.null()]).optional(),
  status: z.enum(['AVAILABLE', 'MAINTENANCE']).optional(),
  notes: z.string().max(1000).optional().nullable(),
  attachmentsJson: z.string().optional().nullable(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    if (Number.isNaN(vehicleId)) {
      return NextResponse.json({ error: 'معرف السيارة غير صالح.' }, { status: 400 });
    }

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
      include: {
        branch: true,
        brand: true,
        consignor: true,
        supplier: true,
        expenses: { orderBy: { expenseDate: 'desc' } },
        transfers: {
          include: { fromBranch: true, toBranch: true, dispatcher: { select: { name: true } }, receiver: { select: { name: true } } },
          orderBy: { dispatchedAt: 'desc' },
        },
        deposits: {
          include: { customer: true },
          orderBy: { depositDate: 'desc' },
        },
        quotes: { orderBy: { createdAt: 'desc' } },
        invoices: {
          include: { customer: true, branch: true },
          orderBy: { issueDate: 'desc' },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }

    const roleAtBranch = assertBranchAccess(scope, vehicle.branchId);
    const sanitized = sanitizeVehicleForRole(
      vehicle as unknown as Record<string, unknown>,
      roleAtBranch
    );
    if (Array.isArray(sanitized.invoices)) {
      sanitized.invoices = (sanitized.invoices as Array<Record<string, unknown>>).map((inv) =>
        sanitizeInvoiceForRole(inv, roleAtBranch)
      );
    }

    return NextResponse.json(sanitized);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);

    const existing = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!existing) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }
    assertBranchAccess(scope, existing.branchId);

    const body = patchVehicleSchema.parse(await request.json());
    const updated = await prisma.vehicle.update({
      where: { id: vehicleId },
      data: {
        plateNumber: body.plateNumber !== undefined ? body.plateNumber : existing.plateNumber,
        color: body.color ?? existing.color,
        mileage: body.mileage !== undefined ? body.mileage : existing.mileage,
        suggestedSalePrice:
          body.suggestedSalePrice !== undefined
            ? body.suggestedSalePrice === null || body.suggestedSalePrice === ''
              ? null
              : toPrismaDecimal(body.suggestedSalePrice)
            : existing.suggestedSalePrice,
        status:
          body.status && existing.status !== 'SOLD' && existing.status !== 'IN_TRANSIT'
            ? body.status
            : existing.status,
        notes: body.notes !== undefined ? body.notes : existing.notes,
        attachmentsJson:
          body.attachmentsJson !== undefined ? body.attachmentsJson : existing.attachmentsJson,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId: existing.branchId,
      action: 'UPDATE_VEHICLE',
      entity: 'Vehicle',
      entityId: vehicleId,
      before: existing,
      after: updated,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
