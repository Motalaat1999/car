import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';
import { vinSchema } from '@/lib/validation/vehicles';
import { postTradeInToInventory } from '@/lib/accounting/ErpAccountingService';

const createTradeInSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  customerId: z.coerce.number().int().positive(),
  vin: vinSchema,
  make: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  year: z.coerce.number().int().min(1980).max(new Date().getFullYear() + 2),
  mileage: z.coerce.number().int().min(0),
  inspectionNotes: z.string().max(1000).optional().nullable(),
  estimatedValue: z.coerce.number().positive(),
});

const patchTradeInSchema = z.object({
  id: z.coerce.number().int().positive(),
  action: z.enum(['APPROVE', 'REJECT', 'CONVERT']),
  approvedValue: z.coerce.number().positive().optional(),
  invoiceId: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const items = await prisma.tradeInAppraisal.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        customer: { select: { id: true, name: true, phone: true } },
        branch: { select: { id: true, code: true, nameAr: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createTradeInSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const branchId = scope.activeBranchId as number;

    const item = await prisma.$transaction(async (tx) => {
      const created = await tx.tradeInAppraisal.create({
        data: {
          branchId,
          customerId: body.customerId,
          vin: body.vin,
          make: body.make,
          model: body.model,
          year: body.year,
          mileage: body.mileage,
          inspectionNotes: body.inspectionNotes ?? null,
          estimatedValue: toPrismaDecimal(body.estimatedValue),
          status: 'PENDING',
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_TRADE_IN',
        entity: 'TradeInAppraisal',
        entityId: created.id,
        ipAddress: scope.ipAddress,
      });
      return created;
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const body = patchTradeInSchema.parse(await request.json());

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.tradeInAppraisal.findFirst({
        where: { id: body.id, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('طلب التقييم غير موجود.');

      if (body.action === 'CONVERT') {
        const converted = await postTradeInToInventory(tx, {
          branchId: existing.branchId,
          appraisalId: existing.id,
          approvedValue: body.approvedValue,
          invoiceId: body.invoiceId ?? null,
          createdById: scope.userId,
        });
        await logAudit(tx, {
          userId: scope.userId,
          branchId: existing.branchId,
          action: 'CONVERT_TRADE_IN',
          entity: 'TradeInAppraisal',
          entityId: existing.id,
          after: { vehicleId: converted.vehicle.id },
          ipAddress: scope.ipAddress,
        });
        return converted;
      }

      const updated = await tx.tradeInAppraisal.update({
        where: { id: existing.id },
        data: {
          status: body.action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
          approvedValue:
            body.action === 'APPROVE'
              ? toPrismaDecimal(body.approvedValue ?? existing.estimatedValue)
              : existing.approvedValue,
          approvedById: scope.userId,
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: `${body.action}_TRADE_IN`,
        entity: 'TradeInAppraisal',
        entityId: existing.id,
        ipAddress: scope.ipAddress,
      });
      return updated;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
