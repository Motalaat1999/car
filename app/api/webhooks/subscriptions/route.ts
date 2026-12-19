import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { encryptSecret } from '@/lib/crypto';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createSubSchema = z.object({
  name: z.string().trim().min(2).max(100),
  targetUrl: z.string().url(),
  events: z.array(z.enum(['vehicle.published', 'vehicle.sold', 'invoice.cleared'])).min(1),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const subs = await prisma.webhookSubscription.findMany({
      select: { id: true, name: true, targetUrl: true, eventsJson: true, isActive: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(subs);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN']);
    const body = createSubSchema.parse(await request.json());

    const secret = crypto.randomBytes(24).toString('hex');
    const created = await prisma.webhookSubscription.create({
      data: {
        name: body.name,
        targetUrl: body.targetUrl,
        secretEncrypted: encryptSecret(secret),
        eventsJson: JSON.stringify(body.events),
      },
      select: { id: true, name: true, targetUrl: true, eventsJson: true, isActive: true },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_WEBHOOK_SUBSCRIPTION',
      entity: 'WebhookSubscription',
      entityId: created.id,
      after: { name: created.name, targetUrl: created.targetUrl },
      ipAddress: scope.ipAddress,
    });
    return NextResponse.json({ ...created, secret }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
