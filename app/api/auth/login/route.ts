import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyPassword, signSessionToken } from '@/lib/crypto';
import { SESSION_COOKIE_NAME, extractClientIp, logAudit, handleApiError } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!email || !password) {
      return NextResponse.json(
        { error: 'البريد الإلكتروني وكلمة المرور مطلوبان.' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        branchAccesses: {
          include: { branch: true },
        },
      },
    });

    if (!user || !user.isActive || !verifyPassword(password, user.passwordHash)) {
      return NextResponse.json(
        { error: 'بيانات الدخول غير صحيحة أو الحساب موقوف.' },
        { status: 401 }
      );
    }

    const token = signSessionToken(user.id, user.email);
    await logAudit(prisma, {
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress: extractClientIp(request),
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      branches: user.branchAccesses
        .filter((a) => a.branch.isActive)
        .map((a) => ({
          branchId: a.branchId,
          branchCode: a.branch.code,
          branchNameAr: a.branch.nameAr,
          role: a.role,
          isMain: a.branch.isMain,
        })),
    });

    const isHttps =
      request.headers.get('x-forwarded-proto') === 'https' ||
      request.nextUrl.protocol === 'https:';

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      maxAge: 60 * 60 * 24 * 7,
    });

    return response;
  } catch (error) {
    return handleApiError(error);
  }
}
