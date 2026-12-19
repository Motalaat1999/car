import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createItemSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  sku: z.string().trim().min(2).max(60),
  nameAr: z.string().trim().min(2).max(160),
  quantity: z.coerce.number().min(0).default(0),
  avgCost: z.coerce.number().min(0).default(0),
  salePrice: z.coerce.number().min(0).default(0),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const items = await prisma.inventoryItem.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      orderBy: { nameAr: 'asc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createItemSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const item = await prisma.inventoryItem.upsert({
      where: { branchId_sku: { branchId, sku: body.sku.toUpperCase() } },
      update: {
        nameAr: body.nameAr,
        quantity: new Prisma.Decimal(body.quantity.toFixed(3)),
        avgCost: toPrismaDecimal(body.avgCost),
        salePrice: toPrismaDecimal(body.salePrice),
      },
      create: {
        branchId,
        sku: body.sku.toUpperCase(),
        nameAr: body.nameAr,
        quantity: new Prisma.Decimal(body.quantity.toFixed(3)),
        avgCost: toPrismaDecimal(body.avgCost),
        salePrice: toPrismaDecimal(body.salePrice),
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'UPSERT_INVENTORY_ITEM',
      entity: 'InventoryItem',
      entityId: item.id,
      after: { sku: item.sku, quantity: item.quantity.toString() },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
