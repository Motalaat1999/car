import { NextRequest, NextResponse } from 'next/server';
import { OwnershipType, VehicleCondition, VehicleStatus } from '@prisma/client';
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
    const sp = request.nextUrl.searchParams;
    const status = sp.get('status');
    const condition = sp.get('condition');
    const ownershipType = sp.get('ownershipType');
    const search = (sp.get('search') || '').trim();
    const pageRaw = sp.get('page');
    const page = pageRaw ? Math.max(1, parseInt(pageRaw, 10) || 1) : null;
    const limit = Math.min(200, Math.max(1, parseInt(sp.get('limit') || '100', 10) || 100));

    const where = {
      branchId: { in: scope.branchFilterIds },
      ...(status && status !== 'ALL' ? { status: status as VehicleStatus } : {}),
      ...(condition && condition !== 'ALL' ? { condition: condition as VehicleCondition } : {}),
      ...(ownershipType && ownershipType !== 'ALL' ? { ownershipType: ownershipType as OwnershipType } : {}),
      ...(search
        ? {
            OR: [
              { vin: { contains: search, mode: 'insensitive' as const } },
              { plateNumber: { contains: search, mode: 'insensitive' as const } },
              { make: { contains: search, mode: 'insensitive' as const } },
              { model: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const select = {
      id: true,
      branchId: true,
      brandId: true,
      vin: true,
      plateNumber: true,
      make: true,
      model: true,
      year: true,
      color: true,
      condition: true,
      ownershipType: true,
      mileage: true,
      originalPurchasePrice: true,
      capitalizedExpenses: true,
      suggestedSalePrice: true,
      status: true,
      purchaseDate: true,
      createdAt: true,
      branch: { select: { id: true, code: true, nameAr: true } },
      brand: { select: { id: true, slug: true, nameAr: true, nameEn: true, logoUrl: true, accentHex: true } },
      consignor: { select: { id: true, name: true, phone: true } },
      supplier: { select: { id: true, name: true } },
      deposits: {
        where: { status: 'ACTIVE' },
        select: {
          id: true,
          amount: true,
          customer: { select: { id: true, name: true, phone: true } },
        },
      },
    };

    if (page !== null) {
      const [total, vehicles] = await Promise.all([
        prisma.vehicle.count({ where }),
        prisma.vehicle.findMany({
          where,
          select,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit,
        }),
      ]);
      const items = vehicles.map((v) =>
        sanitizeVehicleForRole(v as unknown as Record<string, unknown>, scope.effectiveRole)
      );
      return NextResponse.json({
        items,
        total,
        page,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      });
    }

    const vehicles = await prisma.vehicle.findMany({
      where,
      select,
      orderBy: { createdAt: 'desc' },
      take: limit,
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
