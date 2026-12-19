import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { decryptSecret, encryptSecret } from '@/lib/crypto';
import { handleApiError, logAudit, resolveBranchScope } from '@/lib/auth';
import { buildOtpAuthUri, generateTotpSecret, verifyTotpCode } from '@/lib/security/totp';

const twoFaSchema = z.object({
  action: z.enum(['SETUP', 'ENABLE', 'DISABLE']),
  token: z.string().optional(),
});

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const body = twoFaSchema.parse(await request.json());

    if (body.action === 'SETUP') {
      const secret = generateTotpSecret();
      await prisma.user.update({
        where: { id: scope.userId },
        data: { totpSecretEncrypted: encryptSecret(secret), totpEnabled: false },
      });
      return NextResponse.json({
        secret,
        otpauthUri: buildOtpAuthUri({ email: scope.email, secret }),
      });
    }

    const user = await prisma.user.findUnique({ where: { id: scope.userId } });
    if (!user?.totpSecretEncrypted) {
      return NextResponse.json({ error: 'يرجى إعداد 2FA أولاً.' }, { status: 400 });
    }
    const secret = decryptSecret(user.totpSecretEncrypted);

    if (!body.token || !verifyTotpCode(secret, body.token)) {
      return NextResponse.json({ error: 'رمز التحقق غير صحيح.' }, { status: 400 });
    }

    const enabled = body.action === 'ENABLE';
    await prisma.user.update({
      where: { id: scope.userId },
      data: { totpEnabled: enabled },
    });
    await logAudit(prisma, {
      userId: scope.userId,
      action: enabled ? 'ENABLE_2FA' : 'DISABLE_2FA',
      entity: 'User',
      entityId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json({ totpEnabled: enabled });
  } catch (error) {
    return handleApiError(error);
  }
}
