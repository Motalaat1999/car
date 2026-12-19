import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, requireRole, resolveBranchScope, sanitizeVehicleForRole } from '@/lib/auth';
import { BranchTransferService } from '@/lib/transfers/BranchTransferService';

const createTransferSchema = z.object({
  vehicleId: z.coerce.number().int().positive(),
  fromBranchId: z.coerce.number().int().positive().optional(),
  toBranchId: z.coerce.number().int().positive(),
  notes: z.string().max(400).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const direction = request.nextUrl.searchParams.get('direction') || 'ALL'; // OUTGOING | INCOMING | ALL

    const whereClause =
      direction === 'OUTGOING'
        ? { fromBranchId: { in: scope.branchFilterIds } }
        : direction === 'INCOMING'
        ? { toBranchId: { in: scope.branchFilterIds } }
        : {
            OR: [
              { fromBranchId: { in: scope.branchFilterIds } },
              { toBranchId: { in: scope.branchFilterIds } },
            ],
          };

    const transfers = await prisma.branchTransfer.findMany({
      where: whereClause,
      include: {
        vehicle: {
          select: {
            id: true,
            vin: true,
            make: true,
            model: true,
            year: true,
            color: true,
            condition: true,
            originalPurchasePrice: true,
            capitalizedExpenses: true,
          },
        },
        fromBranch: { select: { id: true, code: true, nameAr: true } },
        toBranch: { select: { id: true, code: true, nameAr: true } },
        dispatcher: { select: { id: true, name: true } },
        receiver: { select: { id: true, name: true } },
      },
      orderBy: { dispatchedAt: 'desc' },
    });

    const sanitized = transfers.map((t) => ({
      ...t,
      vehicle: sanitizeVehicleForRole(
        t.vehicle as unknown as Record<string, unknown>,
        scope.effectiveRole
      ),
    }));

    return NextResponse.json(sanitized);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createTransferSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.fromBranchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const fromBranchId = scope.activeBranchId as number;
    const transfer = await BranchTransferService.dispatchTransfer({
      vehicleId: body.vehicleId,
      fromBranchId,
      toBranchId: body.toBranchId,
      notes: body.notes ?? undefined,
      userId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(transfer, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
