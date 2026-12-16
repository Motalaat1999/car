import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const periods = await prisma.accountingPeriod.findMany({
      include: { closedBy: { select: { name: true } } },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
    return NextResponse.json(periods);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);

    const body = await request.json();
    const year = parseInt(body.year, 10);
    const month = parseInt(body.month, 10);
    const isClosed = Boolean(body.isClosed);

    const period = await prisma.accountingPeriod.upsert({
      where: { year_month: { year, month } },
      update: {
        isClosed,
        closedAt: isClosed ? new Date() : null,
        closedById: isClosed ? scope.userId : null,
      },
      create: {
        year,
        month,
        isClosed,
        closedAt: isClosed ? new Date() : null,
        closedById: isClosed ? scope.userId : null,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      action: isClosed ? 'CLOSE_PERIOD' : 'REOPEN_PERIOD',
      entity: 'AccountingPeriod',
      entityId: `${year}-${month}`,
      after: period,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(period);
  } catch (error) {
    return handleApiError(error);
  }
}
