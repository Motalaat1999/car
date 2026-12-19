import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createKeySchema = z.object({
  name: z.string().trim().min(2).max(100),
  scopes: z.array(z.string().trim().min(3)).min(1),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const keys = await prisma.apiKey.findMany({
      select: { id: true, name: true, prefix: true, scopesJson: true, isActive: true, lastUsedAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(keys);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const body = createKeySchema.parse(await request.json());

    const rawKey = `aerp_${crypto.randomBytes(24).toString('hex')}`;
    const keyHash = crypto.createHash('sha256').update(rawKey).digest('hex');
    const prefix = rawKey.slice(0, 12);

    const created = await prisma.apiKey.create({
      data: {
        name: body.name,
        keyHash,
        prefix,
        scopesJson: JSON.stringify(body.scopes),
        createdById: scope.userId,
      },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_API_KEY',
      entity: 'ApiKey',
      entityId: created.id,
      after: { name: created.name, prefix },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json(
      { id: created.id, name: created.name, prefix, apiKey: rawKey },
      { status: 201 }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const id = parseInt(request.nextUrl.searchParams.get('id') || '', 10);
    if (Number.isNaN(id)) return NextResponse.json({ error: 'معرف غير صالح.' }, { status: 400 });
    await prisma.apiKey.update({ where: { id }, data: { isActive: false } });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'REVOKE_API_KEY',
      entity: 'ApiKey',
      entityId: id,
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json({ revoked: true });
  } catch (error) {
    return handleApiError(error);
  }
}
