import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createDocSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  entityType: z.enum(['VEHICLE', 'CUSTOMER', 'SUPPLIER', 'BRANCH', 'EMPLOYEE']),
  entityId: z.coerce.number().int().positive(),
  docType: z.enum(['CUSTOMS_CARD', 'ISTIMARA', 'CR', 'INSURANCE', 'ZATCA_CERT', 'CONTRACT']),
  fileKey: z.string().min(1).max(300),
  url: z.string().min(1).max(500),
  expiresAt: z.string().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const expiringSoon = request.nextUrl.searchParams.get('expiring') === 'true';
    const soon = new Date(Date.now() + 30 * 86_400_000);

    const docs = await prisma.documentArchive.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(expiringSoon ? { expiresAt: { lte: soon, not: null } } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(docs);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createDocSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const branchId = scope.activeBranchId as number;
    const created = await prisma.documentArchive.create({
      data: {
        branchId,
        entityType: body.entityType,
        entityId: body.entityId,
        docType: body.docType,
        fileKey: body.fileKey,
        url: body.url,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        uploadedBy: scope.userId,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'ARCHIVE_DOCUMENT',
      entity: 'DocumentArchive',
      entityId: created.id,
      after: { entityType: created.entityType, entityId: created.entityId, docType: created.docType },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
