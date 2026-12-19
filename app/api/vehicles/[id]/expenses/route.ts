import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postVehicleExpense } from '@/lib/accounting/AccountingService';

const createExpenseSchema = z.object({
  category: z.string().trim().min(2).max(60).optional().default('MAINTENANCE'),
  description: z.string().trim().min(2).max(300).optional().default('مصروف تجهيز/صيانة سيارة'),
  amount: z.coerce.number().positive(),
  vatRate: z.union([z.string(), z.number()]).optional().default('0'),
  isCapitalized: z.boolean().optional().default(true),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER']).optional().default('CASH'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const body = createExpenseSchema.parse(await request.json());

    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }
    assertBranchAccess(scope, vehicle.branchId);

    const result = await prisma.$transaction(async (tx) => {
      const res = await postVehicleExpense(tx, {
        branchId: vehicle.branchId,
        vehicleId: vehicle.id,
        category: body.category,
        description: body.description,
        amount: body.amount,
        vatRate: body.vatRate,
        isCapitalized: body.isCapitalized,
        cashAccountId: body.cashAccountId ?? null,
        paymentMethod: body.paymentMethod,
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: vehicle.branchId,
        action: 'ADD_VEHICLE_EXPENSE',
        entity: 'VehicleExpense',
        entityId: res.expense.id,
        after: res.expense,
        ipAddress: scope.ipAddress,
      });

      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
