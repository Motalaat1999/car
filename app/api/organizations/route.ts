import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createOrgSchema = z.object({
  code: z.string().trim().min(2).max(30),
  nameAr: z.string().trim().min(2).max(140),
  nameEn: z.string().trim().min(2).max(140),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const orgs = await prisma.organization.findMany({ orderBy: { id: 'asc' } });
    return NextResponse.json(orgs);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const body = createOrgSchema.parse(await request.json());
    const org = await prisma.organization.create({
      data: { code: body.code.toUpperCase(), nameAr: body.nameAr, nameEn: body.nameEn },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_ORGANIZATION',
      entity: 'Organization',
      entityId: org.id,
      after: { code: org.code, nameAr: org.nameAr },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(org, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
