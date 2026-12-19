import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const updateLeadSchema = z.object({
  stage: z.enum(['NEW', 'CONTACTED', 'TEST_DRIVE', 'QUOTED', 'DEPOSIT', 'WON', 'LOST']).optional(),
  assignedRepId: z.coerce.number().int().positive().optional().nullable(),
  vehicleId: z.coerce.number().int().positive().optional().nullable(),
  budget: z.union([z.coerce.number().min(0), z.literal('')]).optional().nullable(),
  lostReason: z.string().max(400).optional().nullable(),
  nextFollowUpAt: z.string().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const leadId = parseInt(id, 10);
    if (Number.isNaN(leadId)) return NextResponse.json({ error: 'معرف غير صالح.' }, { status: 400 });

    const lead = await prisma.lead.findFirst({
      where: { id: leadId, branchId: { in: scope.branchFilterIds } },
      include: {
        assignedRep: { select: { id: true, name: true } },
        customer: true,
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
        testDrives: { orderBy: { scheduledAt: 'desc' } },
      },
    });
    if (!lead) return NextResponse.json({ error: 'العميل المحتمل غير موجود.' }, { status: 404 });
    return NextResponse.json(lead);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const { id } = await context.params;
    const leadId = parseInt(id, 10);
    const body = updateLeadSchema.parse(await request.json());

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.lead.findFirst({
        where: { id: leadId, branchId: { in: scope.branchFilterIds } },
      });
      if (!existing) throw new Error('العميل المحتمل غير موجود أو غير مصرح بالوصول إليه.');

      const result = await tx.lead.update({
        where: { id: leadId },
        data: {
          ...(body.stage ? { stage: body.stage } : {}),
          ...(body.assignedRepId !== undefined ? { assignedRepId: body.assignedRepId } : {}),
          ...(body.vehicleId !== undefined ? { vehicleId: body.vehicleId } : {}),
          ...(body.budget !== undefined
            ? { budget: body.budget === '' || body.budget === null ? null : toPrismaDecimal(body.budget) }
            : {}),
          ...(body.lostReason !== undefined ? { lostReason: body.lostReason } : {}),
          ...(body.nextFollowUpAt !== undefined
            ? { nextFollowUpAt: body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null }
            : {}),
          ...(body.notes !== undefined ? { notes: body.notes } : {}),
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: 'UPDATE_LEAD',
        entity: 'Lead',
        entityId: leadId,
        before: { stage: existing.stage },
        after: { stage: result.stage },
        ipAddress: scope.ipAddress,
      });

      return result;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER']);
    const { id } = await context.params;
    const leadId = parseInt(id, 10);

    const existing = await prisma.lead.findFirst({
      where: { id: leadId, branchId: { in: scope.branchFilterIds } },
    });
    if (!existing) return NextResponse.json({ error: 'السجل غير موجود.' }, { status: 404 });

    await prisma.lead.delete({ where: { id: leadId } });
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return handleApiError(error);
  }
}
