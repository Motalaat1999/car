import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, invalidateAuthCache, logAudit, resolveBranchScope } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const sessions = await prisma.userSession.findMany({
      where: { userId: scope.userId, revokedAt: null },
      select: { id: true, jti: true, ipAddress: true, userAgent: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    return NextResponse.json(sessions);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const targetUserIdRaw = request.nextUrl.searchParams.get('userId');
    const targetUserId = targetUserIdRaw ? parseInt(targetUserIdRaw, 10) : scope.userId;

    if (targetUserId !== scope.userId && !scope.isSuperAdmin) {
      return NextResponse.json({ error: 'غير مصرح بإنهاء جلسات مستخدم آخر.' }, { status: 403 });
    }

    const res = await prisma.userSession.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    invalidateAuthCache(targetUserId);

    await logAudit(prisma, {
      userId: scope.userId,
      action: 'REVOKE_ALL_SESSIONS',
      entity: 'User',
      entityId: targetUserId,
      after: { revokedCount: res.count },
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json({ revokedCount: res.count });
  } catch (error) {
    return handleApiError(error);
  }
}
