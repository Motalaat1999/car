import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { Acc } from '@/lib/accounting/constants';
import { toPrismaDecimal } from '@/lib/money';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const accounts = await prisma.branchCashAccount.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        account: { select: { code: true, nameAr: true } },
      },
      orderBy: [{ branchId: 'asc' }, { code: 'asc' }],
    });
    return NextResponse.json(accounts);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const branchId = scope.activeBranchId as number;
    const type = body.type || 'CASH_SAFE';
    const glCode = type === 'BANK_ACCOUNT' ? Acc.Bank : Acc.Cash;
    const glAcc = await prisma.account.findUnique({ where: { code: glCode } });
    if (!glAcc) throw new Error('حساب الدليل المحاسبي غير موجود.');

    const created = await prisma.branchCashAccount.create({
      data: {
        branchId,
        accountId: glAcc.id,
        code: String(body.code).trim().toUpperCase(),
        nameAr: String(body.nameAr).trim(),
        type,
        balance: toPrismaDecimal(0),
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_CASH_ACCOUNT',
      entity: 'BranchCashAccount',
      entityId: created.id,
      after: created,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(created, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
