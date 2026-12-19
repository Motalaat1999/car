import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createPoSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  supplierId: z.coerce.number().int().positive(),
  totalAmount: z.coerce.number().positive(),
  currency: z.string().trim().min(3).max(5).default('SAR'),
  exchangeRate: z.coerce.number().positive().default(1),
  itemsJson: z.string().min(2),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const orders = await prisma.purchaseOrder.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: { supplier: { select: { id: true, name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(orders);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createPoSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const count = await prisma.purchaseOrder.count();
    const poNumber = `PO-${new Date().getFullYear()}-${String(count + 1).padStart(5, '0')}`;

    const po = await prisma.purchaseOrder.create({
      data: {
        branchId,
        poNumber,
        supplierId: body.supplierId,
        status: 'DRAFT',
        totalAmount: toPrismaDecimal(body.totalAmount),
        currency: body.currency.toUpperCase(),
        exchangeRate: new Prisma.Decimal(body.exchangeRate.toFixed(6)),
        itemsJson: body.itemsJson,
        createdById: scope.userId,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_PO',
      entity: 'PurchaseOrder',
      entityId: po.id,
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(po, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
