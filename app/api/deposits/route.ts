import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postDeposit } from '@/lib/accounting/AccountingService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const deposits = await prisma.deposit.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { nameAr: true, code: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
        customer: { select: { id: true, name: true, phone: true } },
        receivedBy: { select: { id: true, name: true } },
      },
      orderBy: { depositDate: 'desc' },
    });
    return NextResponse.json(deposits);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);

    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postDeposit(tx, {
        branchId,
        vehicleId: parseInt(body.vehicleId, 10),
        customerId: parseInt(body.customerId, 10),
        amount: body.amount,
        paymentMethod: body.paymentMethod || 'CASH',
        cashAccountId: body.cashAccountId ? parseInt(body.cashAccountId, 10) : null,
        notes: body.notes,
        receivedById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_DEPOSIT',
        entity: 'Deposit',
        entityId: res.deposit.id,
        after: res.deposit,
        ipAddress: scope.ipAddress,
      });

      return res;
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
