import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createAssetSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  assetCode: z.string().trim().min(2).max(40),
  nameAr: z.string().trim().min(2).max(160),
  category: z.enum(['BUILDING', 'EQUIPMENT', 'FURNITURE', 'SERVICE_CAR', 'IT']),
  purchaseDate: z.string().min(4),
  purchaseCost: z.coerce.number().positive(),
  salvageValue: z.coerce.number().min(0).default(0),
  usefulLifeMonths: z.coerce.number().int().positive(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const assets = await prisma.fixedAsset.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: { branch: { select: { id: true, code: true, nameAr: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(assets);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createAssetSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const asset = await prisma.fixedAsset.create({
      data: {
        branchId,
        assetCode: body.assetCode.toUpperCase(),
        nameAr: body.nameAr,
        category: body.category,
        purchaseDate: new Date(body.purchaseDate),
        purchaseCost: toPrismaDecimal(body.purchaseCost),
        salvageValue: toPrismaDecimal(body.salvageValue),
        usefulLifeMonths: body.usefulLifeMonths,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_FIXED_ASSET',
      entity: 'FixedAsset',
      entityId: asset.id,
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(asset, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
