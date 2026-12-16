import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postVehicleExpense } from '@/lib/accounting/AccountingService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const body = await request.json();

    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }
    assertBranchAccess(scope, vehicle.branchId);

    const result = await prisma.$transaction(async (tx) => {
      const res = await postVehicleExpense(tx, {
        branchId: vehicle.branchId,
        vehicleId: vehicle.id,
        category: body.category || 'MAINTENANCE',
        description: body.description || 'مصروف تجهيز/صيانة سيارة',
        amount: body.amount,
        vatRate: body.vatRate ?? '0',
        isCapitalized: body.isCapitalized !== false,
        cashAccountId: body.cashAccountId ? parseInt(body.cashAccountId, 10) : null,
        paymentMethod: body.paymentMethod === 'BANK_TRANSFER' ? 'BANK_TRANSFER' : 'CASH',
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
