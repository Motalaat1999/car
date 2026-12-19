import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';

const createCostCenterSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  code: z.string().trim().min(2).max(30),
  nameAr: z.string().trim().min(2).max(120),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const items = await prisma.costCenter.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      orderBy: { code: 'asc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createCostCenterSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const item = await prisma.costCenter.create({
      data: { branchId, code: body.code.toUpperCase(), nameAr: body.nameAr },
    });
    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
