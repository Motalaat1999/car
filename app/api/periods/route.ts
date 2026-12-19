import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

const periodSchema = z.object({
  year: z.coerce.number().int().min(2020).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  isClosed: z.boolean(),
  branchId: z.coerce.number().int().positive().optional().nullable().or(z.literal('')),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const periods = await prisma.accountingPeriod.findMany({
      where: scope.isSuperAdmin
        ? undefined
        : { OR: [{ branchId: null }, { branchId: { in: scope.branchFilterIds } }] },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        closedBy: { select: { name: true } },
      },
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

    const body = periodSchema.parse(await request.json());
    const year = body.year;
    const month = body.month;
    const isClosed = body.isClosed;
    const branchId: number | null =
      body.branchId !== undefined && body.branchId !== null && body.branchId !== ''
        ? Number(body.branchId)
        : null;

    if (branchId === null && !scope.isSuperAdmin) {
      return NextResponse.json(
        { error: 'إغلاق الفترة على مستوى جميع الفروع متاح للمدير العام فقط.' },
        { status: 403 }
      );
    }

    if (branchId !== null && !scope.allowedBranchIds.includes(branchId)) {
      return NextResponse.json(
        { error: 'غير مصرح بإدارة فترة محاسبية لفرع آخر.' },
        { status: 403 }
      );
    }

    const existing = await prisma.accountingPeriod.findFirst({
      where: { branchId, year, month },
    });

    const period = existing
      ? await prisma.accountingPeriod.update({
          where: { id: existing.id },
          data: {
            isClosed,
            closedAt: isClosed ? new Date() : null,
            closedById: isClosed ? scope.userId : null,
          },
        })
      : await prisma.accountingPeriod.create({
          data: {
            branchId,
            year,
            month,
            isClosed,
            closedAt: isClosed ? new Date() : null,
            closedById: isClosed ? scope.userId : null,
          },
        });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: isClosed ? 'CLOSE_PERIOD' : 'REOPEN_PERIOD',
      entity: 'AccountingPeriod',
      entityId: `${branchId ?? 'ALL'}-${year}-${month}`,
      after: period,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(period);
  } catch (error) {
    return handleApiError(error);
  }
}
