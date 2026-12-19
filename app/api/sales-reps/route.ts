import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const upsertRepSchema = z.object({
  userId: z.coerce.number().int().positive(),
  branchId: z.coerce.number().int().positive().optional(),
  commissionMode: z.enum(['FIXED_PER_CAR', 'PERCENTAGE', 'TIERED']).default('PERCENTAGE'),
  baseCommissionValue: z.coerce.number().min(0).default(0),
  tiersJson: z.string().optional().nullable(),
  maxDiscountPercent: z.coerce.number().min(0).max(50).default(3),
  isActive: z.boolean().optional().default(true),
  target: z
    .object({
      year: z.coerce.number().int().min(2020).max(2100),
      month: z.coerce.number().int().min(1).max(12),
      targetCars: z.coerce.number().int().min(0),
      targetRevenue: z.coerce.number().min(0),
    })
    .optional(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);

    const profiles = await prisma.salesRepProfile.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, isActive: true } },
        branch: { select: { id: true, code: true, nameAr: true } },
        targets: { orderBy: [{ year: 'desc' }, { month: 'desc' }], take: 6 },
      },
      orderBy: { id: 'asc' },
    });

    return NextResponse.json(profiles);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = upsertRepSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const profile = await tx.salesRepProfile.upsert({
        where: { userId: body.userId },
        update: {
          branchId,
          commissionMode: body.commissionMode,
          baseCommissionValue: toPrismaDecimal(body.baseCommissionValue),
          tiersJson: body.tiersJson ?? null,
          maxDiscountPercent: toPrismaDecimal(body.maxDiscountPercent),
          isActive: body.isActive,
        },
        create: {
          userId: body.userId,
          branchId,
          commissionMode: body.commissionMode,
          baseCommissionValue: toPrismaDecimal(body.baseCommissionValue),
          tiersJson: body.tiersJson ?? null,
          maxDiscountPercent: toPrismaDecimal(body.maxDiscountPercent),
          isActive: body.isActive,
        },
      });

      if (body.target) {
        await tx.salesTarget.upsert({
          where: {
            repProfileId_year_month: {
              repProfileId: profile.id,
              year: body.target.year,
              month: body.target.month,
            },
          },
          update: {
            targetCars: body.target.targetCars,
            targetRevenue: toPrismaDecimal(body.target.targetRevenue),
          },
          create: {
            repProfileId: profile.id,
            year: body.target.year,
            month: body.target.month,
            targetCars: body.target.targetCars,
            targetRevenue: toPrismaDecimal(body.target.targetRevenue),
          },
        });
      }

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'UPSERT_SALES_REP',
        entity: 'SalesRepProfile',
        entityId: profile.id,
        ipAddress: scope.ipAddress,
      });

      return profile;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
