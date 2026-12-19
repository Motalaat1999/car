import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createMediaSchema = z.object({
  fileKey: z.string().min(1).max(300),
  url: z.string().min(1).max(500),
  mediaType: z.enum(['IMAGE', 'VIDEO', 'INSPECTION_PDF']).default('IMAGE'),
  isPrimary: z.boolean().optional().default(false),
  sortOrder: z.coerce.number().int().min(0).optional().default(0),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const vehicle = await prisma.vehicle.findFirst({
      where: { id: vehicleId, branchId: { in: scope.branchFilterIds } },
      select: { id: true },
    });
    if (!vehicle) return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });

    const media = await prisma.vehicleMedia.findMany({
      where: { vehicleId },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    });
    return NextResponse.json(media);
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
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'SALES_REP']);
    const { id } = await context.params;
    const vehicleId = parseInt(id, 10);
    const body = createMediaSchema.parse(await request.json());

    const created = await prisma.$transaction(async (tx) => {
      if (body.isPrimary) {
        await tx.vehicleMedia.updateMany({ where: { vehicleId }, data: { isPrimary: false } });
      }
      const media = await tx.vehicleMedia.create({
        data: {
          vehicleId,
          fileKey: body.fileKey,
          url: body.url,
          mediaType: body.mediaType,
          isPrimary: body.isPrimary,
          sortOrder: body.sortOrder,
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        action: 'ADD_VEHICLE_MEDIA',
        entity: 'VehicleMedia',
        entityId: media.id,
        after: { vehicleId, mediaType: media.mediaType },
        ipAddress: scope.ipAddress,
      });
      return media;
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
