import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';
import { postVehicleExpense } from '@/lib/accounting/AccountingService';

const stepSchema = z.object({
  stage: z.enum(['INSPECTION', 'MECHANICAL', 'BODY_PAINT', 'DETAILING', 'PHOTOGRAPHY', 'READY']),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']),
  cost: z.coerce.number().min(0).default(0),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const steps = await prisma.vehicleReconditioningStep.findMany({
      where: { vehicleId, branchId: { in: scope.branchFilterIds } },
      orderBy: { id: 'asc' },
    });
    return NextResponse.json(steps);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const body = stepSchema.parse(await request.json());

    const step = await prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findFirst({
        where: { id: vehicleId, branchId: { in: scope.branchFilterIds } },
      });
      if (!vehicle) throw new Error('السيارة غير موجودة.');

      let vehicleExpenseId: number | null = null;
      if (body.status === 'COMPLETED' && body.cost > 0) {
        const expRes = await postVehicleExpense(tx, {
          branchId: vehicle.branchId,
          vehicleId: vehicle.id,
          category: 'MAINTENANCE',
          description: `تجهيز سيارة (PDI) — مرحلة ${body.stage}`,
          amount: body.cost,
          vatRate: '0',
          isCapitalized: true,
          cashAccountId: body.cashAccountId ?? null,
          createdById: scope.userId,
        });
        vehicleExpenseId = expRes.expense.id;
      }

      const created = await tx.vehicleReconditioningStep.create({
        data: {
          branchId: vehicle.branchId,
          vehicleId: vehicle.id,
          stage: body.stage,
          status: body.status,
          cost: toPrismaDecimal(body.cost),
          vehicleExpenseId,
          startedAt: body.status === 'IN_PROGRESS' ? new Date() : null,
          completedAt: body.status === 'COMPLETED' ? new Date() : null,
          notes: body.notes ?? null,
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: vehicle.branchId,
        action: 'CREATE_PDI_STEP',
        entity: 'VehicleReconditioningStep',
        entityId: created.id,
        after: { vehicleId: vehicle.id, stage: body.stage, status: body.status },
        ipAddress: scope.ipAddress,
      });
      return created;
    });

    return NextResponse.json(step, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

const patchStepSchema = z.object({
  stepId: z.coerce.number().int().positive(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']),
  cost: z.coerce.number().min(0).optional(),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
});

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const body = patchStepSchema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.vehicleReconditioningStep.findFirst({
        where: { id: body.stepId, vehicleId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('مرحلة التجهيز غير موجودة.');

      const effectiveCost = body.cost !== undefined ? body.cost : Number(existing.cost);
      let vehicleExpenseId = existing.vehicleExpenseId;

      if (body.status === 'COMPLETED' && effectiveCost > 0 && !vehicleExpenseId) {
        const expRes = await postVehicleExpense(tx, {
          branchId: existing.branchId,
          vehicleId,
          category: 'MAINTENANCE',
          description: `تجهيز سيارة (PDI) — مرحلة ${existing.stage}`,
          amount: effectiveCost,
          vatRate: '0',
          isCapitalized: true,
          cashAccountId: body.cashAccountId ?? null,
          createdById: scope.userId,
        });
        vehicleExpenseId = expRes.expense.id;
      }

      const step = await tx.vehicleReconditioningStep.update({
        where: { id: existing.id },
        data: {
          status: body.status,
          cost: toPrismaDecimal(effectiveCost),
          vehicleExpenseId,
          startedAt: body.status === 'IN_PROGRESS' ? existing.startedAt ?? new Date() : existing.startedAt,
          completedAt: body.status === 'COMPLETED' ? new Date() : existing.completedAt,
          notes: body.notes !== undefined ? body.notes : existing.notes,
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'UPDATE_PDI_STEP',
        entity: 'VehicleReconditioningStep',
        entityId: step.id,
        after: { vehicleId, status: body.status, cost: effectiveCost },
        ipAddress: scope.ipAddress,
      });
      return step;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
