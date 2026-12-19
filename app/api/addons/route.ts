import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';
import { Prisma } from '@prisma/client';

const createAddonSchema = z.object({
  code: z.string().trim().min(2).max(40),
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  defaultPrice: z.coerce.number().min(0),
  vatRate: z.coerce.number().min(0).max(1).default(0.15),
  accountCode: z.string().trim().min(4).max(10).default('4105'),
});

export async function GET(request: NextRequest) {
  try {
    await resolveBranchScope(request);
    const items = await prisma.addOnProduct.findMany({ orderBy: { id: 'asc' } });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const body = createAddonSchema.parse(await request.json());

    const created = await prisma.addOnProduct.create({
      data: {
        code: body.code.toUpperCase(),
        nameAr: body.nameAr,
        nameEn: body.nameEn,
        defaultPrice: toPrismaDecimal(body.defaultPrice),
        vatRate: new Prisma.Decimal(body.vatRate.toFixed(4)),
        accountCode: body.accountCode,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_ADDON_PRODUCT',
      entity: 'AddOnProduct',
      entityId: created.id,
      after: { code: created.code, nameAr: created.nameAr },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
