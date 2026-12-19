import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import {
  handleApiError,
  logAudit,
  requireRole,
  resolveBranchScope,
  sanitizeVehicleForRole,
} from '@/lib/auth';
import { postVehiclePurchase } from '@/lib/accounting/AccountingService';
import { matchBrandIdByMake } from '@/lib/brands';
import { toPrismaDecimal } from '@/lib/money';
import { createVehicleSchema } from '@/lib/validation/vehicles';
import { dispatchWebhookEvent } from '@/lib/webhooks/dispatcher';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const status = request.nextUrl.searchParams.get('status');
    const condition = request.nextUrl.searchParams.get('condition');
    const ownershipType = request.nextUrl.searchParams.get('ownershipType');
    const search = (request.nextUrl.searchParams.get('search') || '').trim();

    const vehicles = await prisma.vehicle.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(status && status !== 'ALL' ? { status } : {}),
        ...(condition && condition !== 'ALL' ? { condition } : {}),
        ...(ownershipType && ownershipType !== 'ALL' ? { ownershipType } : {}),
        ...(search
          ? {
              OR: [
                { vin: { contains: search, mode: 'insensitive' } },
                { plateNumber: { contains: search, mode: 'insensitive' } },
                { make: { contains: search, mode: 'insensitive' } },
                { model: { contains: search, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        brand: true,
        consignor: { select: { id: true, name: true, phone: true } },
        supplier: { select: { id: true, name: true } },
        deposits: {
          where: { status: 'ACTIVE' },
          include: { customer: { select: { id: true, name: true, phone: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const sanitized = vehicles.map((v) =>
      sanitizeVehicleForRole(v as unknown as Record<string, unknown>, scope.effectiveRole)
    );

    return NextResponse.json(sanitized);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.json();
    const body = createVehicleSchema.parse(rawBody);
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const ownershipType = body.ownershipType === 'CONSIGNMENT' ? 'CONSIGNMENT' : 'OWNED';
      const purchasePrice = ownershipType === 'CONSIGNMENT' ? 0 : body.originalPurchasePrice ?? body.cost ?? 0;

      let resolvedBrandId: number | null = body.brandId ?? null;
      let resolvedMake = body.make;
      if (resolvedBrandId) {
        const brandRecord = await tx.carBrand.findUnique({ where: { id: resolvedBrandId } });
        if (brandRecord) {
          if (!resolvedMake) resolvedMake = brandRecord.nameAr;
        } else {
          resolvedBrandId = null;
        }
      }
      if (!resolvedBrandId && resolvedMake) {
        resolvedBrandId = await matchBrandIdByMake(tx, resolvedMake);
      }

      const vehicle = await tx.vehicle.create({
        data: {
          branchId,
          brandId: resolvedBrandId,
          vin: body.vin,
          plateNumber: body.plateNumber ? body.plateNumber.trim() : null,
          make: resolvedMake,
          model: body.model,
          year: body.year,
          color: body.color || 'أبيض',
          condition: body.condition,
          ownershipType,
          consignorId: body.consignorId ?? null,
          consignmentFeeType: body.consignmentFeeType ?? null,
          consignmentFeeValue:
            body.consignmentFeeValue !== undefined &&
            body.consignmentFeeValue !== null &&
            body.consignmentFeeValue !== ''
              ? toPrismaDecimal(body.consignmentFeeValue)
              : null,
          mileage: body.mileage,
          originalPurchasePrice: toPrismaDecimal(purchasePrice),
          capitalizedExpenses: toPrismaDecimal(0),
          suggestedSalePrice:
            body.suggestedSalePrice !== undefined &&
            body.suggestedSalePrice !== null &&
            body.suggestedSalePrice !== ''
              ? toPrismaDecimal(body.suggestedSalePrice)
              : null,
          status: 'AVAILABLE',
          supplierId: body.supplierId ?? null,
          notes: body.notes ?? null,
        },
        include: {
          branch: { select: { id: true, code: true, nameAr: true } },
          brand: true,
        },
      });

      const purchaseRes = await postVehiclePurchase(tx, {
        branchId,
        vehicleId: vehicle.id,
        vin: vehicle.vin,
        condition: vehicle.condition,
        ownershipType,
        purchasePrice,
        vatRate: body.vatRate ?? '0.15',
        vatScheme: body.vatScheme ?? (vehicle.condition === 'USED' ? 'EXEMPT' : 'STANDARD'),
        supplierId: vehicle.supplierId,
        paymentMethod: body.paymentMethod,
        cashAccountId: body.cashAccountId ?? null,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_VEHICLE',
        entity: 'Vehicle',
        entityId: vehicle.id,
        after: { vin: vehicle.vin, make: vehicle.make, model: vehicle.model, ownershipType },
        ipAddress: scope.ipAddress,
      });

      return { vehicle, purchaseInvoice: purchaseRes?.purchaseInvoice ?? null };
    });

    void dispatchWebhookEvent('vehicle.published', {
      vehicleId: result.vehicle.id,
      vin: result.vehicle.vin,
      make: result.vehicle.make,
      model: result.vehicle.model,
      year: result.vehicle.year,
      branchId: result.vehicle.branchId,
    }).catch(() => {});

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
