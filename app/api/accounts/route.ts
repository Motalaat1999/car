import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getAuthContext, handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';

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
    const body = await request.json();

    if (!body.code || !body.nameAr || !body.type) {
      return NextResponse.json(
        { error: 'كود الحساب واسمه العربي ونوعه حقول مطلوبة.' },
        { status: 400 }
      );
    }

    const normalSide =
      body.normalSide ||
      (body.type === 'ASSET' || body.type === 'EXPENSE' ? 'DEBIT' : 'CREDIT');

    const account = await prisma.account.create({
      data: {
        code: String(body.code).trim(),
        nameAr: String(body.nameAr).trim(),
        nameEn: String(body.nameEn || body.nameAr).trim(),
        type: body.type,
        normalSide,
        isSystem: false,
      },
    });

    return NextResponse.json(account, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
