import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const rateSchema = z.object({
  code: z.string().trim().min(3).max(5),
  nameAr: z.string().trim().min(2).max(60),
  symbol: z.string().trim().min(1).max(10),
  isBase: z.boolean().optional().default(false),
  rateToBase: z.coerce.number().positive(),
});

export async function GET(request: NextRequest) {
  try {
    await resolveBranchScope(request);
    const currencies = await prisma.currency.findMany({
      include: { exchangeRates: { orderBy: { effectiveDate: 'desc' }, take: 5 } },
      orderBy: { code: 'asc' },
    });
    return NextResponse.json(currencies);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const body = rateSchema.parse(await request.json());

    const result = await prisma.$transaction(async (tx) => {
      const currency = await tx.currency.upsert({
        where: { code: body.code.toUpperCase() },
        update: { nameAr: body.nameAr, symbol: body.symbol, isBase: body.isBase },
        create: {
          code: body.code.toUpperCase(),
          nameAr: body.nameAr,
          symbol: body.symbol,
          isBase: body.isBase,
        },
      });
      const rate = await tx.exchangeRate.create({
        data: {
          currencyId: currency.id,
          rateToBase: new Prisma.Decimal(body.rateToBase.toFixed(6)),
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        action: 'UPSERT_CURRENCY_RATE',
        entity: 'Currency',
        entityId: currency.id,
        after: { code: currency.code, rateToBase: body.rateToBase },
        ipAddress: scope.ipAddress,
      });
      return { currency, rate };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
