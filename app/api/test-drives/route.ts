import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createTestDriveSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  leadId: z.coerce.number().int().positive(),
  vehicleId: z.coerce.number().int().positive(),
  driverLicense: z.string().trim().min(3).max(60),
  scheduledAt: z.string().min(4),
  notes: z.string().max(500).optional().nullable(),
});

const patchTestDriveSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'CANCELLED']),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const items = await prisma.testDrive.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        lead: { select: { id: true, fullName: true, phone: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
      },
      orderBy: { scheduledAt: 'desc' },
    });
    return NextResponse.json(items);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createTestDriveSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'SALES_REP']);
    const branchId = scope.activeBranchId as number;

    const item = await prisma.$transaction(async (tx) => {
      const td = await tx.testDrive.create({
        data: {
          branchId,
          leadId: body.leadId,
          vehicleId: body.vehicleId,
          driverLicense: body.driverLicense,
          scheduledAt: new Date(body.scheduledAt),
          notes: body.notes ?? null,
        },
      });
      await tx.lead.updateMany({
        where: { id: body.leadId, branchId },
        data: { stage: 'TEST_DRIVE' },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'SCHEDULE_TEST_DRIVE',
        entity: 'TestDrive',
        entityId: td.id,
        ipAddress: scope.ipAddress,
      });
      return td;
    });

    return NextResponse.json(item, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'SALES_REP']);
    const body = patchTestDriveSchema.parse(await request.json());

    const updated = await prisma.testDrive.update({
      where: { id: body.id },
      data: {
        status: body.status,
        completedAt: body.status === 'COMPLETED' ? new Date() : null,
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });
    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
