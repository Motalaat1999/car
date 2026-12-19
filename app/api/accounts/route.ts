import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const createAccountSchema = z.object({
  code: z.string().trim().min(2).max(20),
  nameAr: z.string().trim().min(2).max(160),
  nameEn: z.string().trim().max(160).optional(),
  type: z.enum(['ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE']),
  normalSide: z.enum(['DEBIT', 'CREDIT']).optional(),
});

export async function GET(request: NextRequest) {
  try {
    await getAuthContext(request);
    const accounts = await prisma.account.findMany({
      orderBy: { code: 'asc' },
    });
    return NextResponse.json(accounts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const body = createAccountSchema.parse(await request.json());

    const normalSide =
      body.normalSide ||
      (body.type === 'ASSET' || body.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT');

    const account = await prisma.account.create({
      data: {
        code: body.code,
        nameAr: body.nameAr,
        nameEn: body.nameEn || body.nameAr,
        type: body.type,
        normalSide,
        isSystem: false,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      action: 'CREATE_ACCOUNT',
      entity: 'Account',
      entityId: account.id,
      after: { code: account.code, nameAr: account.nameAr, type: account.type },
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(account, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
