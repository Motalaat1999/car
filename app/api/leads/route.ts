import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createLeadSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  fullName: z.string().trim().min(2, 'الاسم مطلوب.').max(140),
  phone: z.string().trim().min(7, 'رقم الجوال مطلوب.').max(30),
  source: z.enum(['SHOWROOM', 'WHATSAPP', 'PHONE', 'WEBSITE', 'SOCIAL', 'REFERRAL']).default('SHOWROOM'),
  stage: z.enum(['NEW', 'CONTACTED', 'TEST_DRIVE', 'QUOTED', 'DEPOSIT', 'WON', 'LOST']).default('NEW'),
  assignedRepId: z.coerce.number().int().positive().optional().nullable(),
  vehicleId: z.coerce.number().int().positive().optional().nullable(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  budget: z.union([z.coerce.number().min(0), z.literal('')]).optional().nullable(),
  nextFollowUpAt: z.string().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const stage = request.nextUrl.searchParams.get('stage');
    const overdue = request.nextUrl.searchParams.get('overdue') === 'true';

    const leads = await prisma.lead.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(scope.effectiveRole === 'SALES_REP' ? { assignedRepId: scope.userId } : {}),
        ...(stage && stage !== 'ALL' ? { stage: stage as z.infer<typeof createLeadSchema>['stage'] } : {}),
        ...(overdue
          ? {
              nextFollowUpAt: { lte: new Date() },
              stage: { notIn: ['WON', 'LOST'] },
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        assignedRep: { select: { id: true, name: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
        testDrives: { orderBy: { scheduledAt: 'desc' }, take: 3 },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(leads);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json();
    const body = createLeadSchema.parse(raw);
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const branchId = scope.activeBranchId as number;

    const lead = await prisma.$transaction(async (tx) => {
      const created = await tx.lead.create({
        data: {
          branchId,
          assignedRepId: body.assignedRepId ?? scope.userId,
          customerId: body.customerId ?? null,
          vehicleId: body.vehicleId ?? null,
          fullName: body.fullName,
          phone: body.phone,
          source: body.source,
          stage: body.stage,
          budget:
            body.budget !== undefined && body.budget !== null && body.budget !== ''
              ? toPrismaDecimal(body.budget)
              : null,
          nextFollowUpAt: body.nextFollowUpAt ? new Date(body.nextFollowUpAt) : null,
          notes: body.notes ?? null,
        },
        include: {
          assignedRep: { select: { id: true, name: true } },
          vehicle: { select: { id: true, make: true, model: true, year: true } },
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_LEAD',
        entity: 'Lead',
        entityId: created.id,
        after: { fullName: created.fullName, stage: created.stage },
        ipAddress: scope.ipAddress,
      });

      return created;
    });

    return NextResponse.json(lead, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
