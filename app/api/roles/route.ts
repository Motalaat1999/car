import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createRoleSchema = z.object({
  name: z.string().trim().min(2).max(80),
  permissions: z.array(z.string().trim().min(3)).min(1),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER']);
    const roles = await prisma.customRole.findMany({ orderBy: { id: 'asc' } });
    return NextResponse.json(roles);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const body = createRoleSchema.parse(await request.json());

    const created = await prisma.customRole.upsert({
      where: { name: body.name },
      update: { permissionsJson: JSON.stringify(body.permissions) },
      create: { name: body.name, permissionsJson: JSON.stringify(body.permissions) },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'UPSERT_CUSTOM_ROLE',
      entity: 'CustomRole',
      entityId: created.id,
      after: { name: created.name },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
