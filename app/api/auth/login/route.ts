import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const loginSchema = z.object({
  email: z.string().trim().email('يرجى إدخال بريد إلكتروني صحيح.'),
  password: z.string().min(1, 'كلمة المرور مطلوبة.'),
  totpToken: z.string().trim().optional(),
});
import { decryptSecret, verifyPassword, signSessionToken } from '@/lib/crypto';
import { SESSION_COOKIE_NAME, extractClientIp, logAudit, handleApiError } from '@/lib/auth';
import { checkRateLimit, recordFailedAttempt, resetRateLimit } from '@/lib/rate-limit';
import { verifyTotpCode } from '@/lib/security/totp';

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json();
    const parsed = loginSchema.safeParse(raw);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'البريد الإلكتروني وكلمة المرور مطلوبان.' },
        { status: 400 }
      );
    }
    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    const ipAddress = extractClientIp(request) ?? 'unknown';
    const rateLimitKey = `login:${ipAddress}:${email}`;
    const rateCheck = await checkRateLimit(rateLimitKey, 5, 15 * 60);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `تم تجاوز الحد المسموح لمحاولات الدخول الفاشلة. يرجى المحاولة بعد ${Math.ceil(rateCheck.retryAfterSeconds / 60)} دقيقة.`,
        },
        {
          status: 429,
          headers: { 'Retry-After': String(rateCheck.retryAfterSeconds) },
        }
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
      await recordFailedAttempt(rateLimitKey, 15 * 60);
      return NextResponse.json(
        { error: 'بيانات الدخول غير صحيحة أو الحساب موقوف.' },
        { status: 401 }
      );
    }

    await resetRateLimit(rateLimitKey);

    // Enforce 2FA / TOTP if enabled on this user account
    if (user.totpEnabled && user.totpSecretEncrypted) {
      const totpToken = parsed.data.totpToken ?? '';
      if (!totpToken) {
        return NextResponse.json(
          { error: 'يرجى إدخال رمز المصادقة الثنائية (2FA).', requires2FA: true },
          { status: 401 }
        );
      }
      const secret = decryptSecret(user.totpSecretEncrypted);
      if (!verifyTotpCode(secret, totpToken)) {
        await recordFailedAttempt(rateLimitKey, 15 * 60);
        return NextResponse.json(
          { error: 'رمز المصادقة الثنائية (2FA) غير صحيح.', requires2FA: true },
          { status: 401 }
        );
      }
    }

    const activeAccesses = user.branchAccesses.filter((a) => a.branch.isActive);
    const rolePriority: Record<string, number> = {
      SUPER_ADMIN: 4,
      BRANCH_MANAGER: 3,
      ACCOUNTANT: 2,
      SALES_REP: 1,
    };
    const highestRole = activeAccesses.reduce(
      (best, a) => ((rolePriority[a.role] ?? 0) > (rolePriority[best] ?? 0) ? a.role : best),
      'SALES_REP'
    );

    // Optional hard enforcement of 2FA for privileged financial/admin roles when ENFORCE_STAFF_2FA=true
    if (
      process.env.ENFORCE_STAFF_2FA === 'true' &&
      (highestRole === 'SUPER_ADMIN' || highestRole === 'ACCOUNTANT') &&
      !user.totpEnabled
    ) {
      return NextResponse.json(
        {
          error: 'يتطلب هذا الدور تفعيل المصادقة الثنائية (2FA) قبل تسجيل الدخول.',
          mustEnable2FA: true,
        },
        { status: 403 }
      );
    }
    const allowedBranchIds = activeAccesses.map((a) => a.branchId);
    const ttlSeconds = 60 * 60 * 24 * 7;
    const jti = crypto.randomUUID();

    // Persist session record for instant Revoke All support
    await prisma.userSession.create({
      data: {
        jti,
        userId: user.id,
        ipAddress: ipAddress === 'unknown' ? null : ipAddress,
        userAgent: request.headers.get('user-agent')?.slice(0, 250) ?? null,
        expiresAt: new Date(Date.now() + ttlSeconds * 1000),
      },
    });

    const token = signSessionToken(user.id, user.email, ttlSeconds, {
      jti,
      role: highestRole,
      allowedBranchIds,
    });
    await logAudit(prisma, {
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      entityId: user.id,
      ipAddress: ipAddress === 'unknown' ? null : ipAddress,
    });

    const response = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
      },
      branches: activeAccesses.map((a) => ({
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
