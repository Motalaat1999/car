import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, HttpError, resolveBranchScope } from '@/lib/auth';
import { roundMoney, sumDec } from '@/lib/money';

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const repId = parseInt(id, 10);
    if (Number.isNaN(repId)) return NextResponse.json({ error: 'معرف غير صالح.' }, { status: 400 });

    const now = new Date();
    const year = parseInt(request.nextUrl.searchParams.get('year') || String(now.getFullYear()), 10);
    const month = parseInt(request.nextUrl.searchParams.get('month') || String(now.getMonth() + 1), 10);

    const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const end = new Date(year, month, 0, 23, 59, 59, 999);

    const profile = await prisma.salesRepProfile.findFirst({
      where: {
        OR: [{ id: repId }, { userId: repId }],
        branchId: { in: scope.branchFilterIds },
      },
      include: {
        user: { select: { id: true, name: true } },
        targets: { where: { year, month } },
      },
    });
    if (!profile) return NextResponse.json({ error: 'ملف المندوب غير موجود.' }, { status: 404 });

    if (scope.effectiveRole === 'SALES_REP' && profile.userId !== scope.userId) {
      throw new HttpError(403, 'غير مصرح: لا يمكنك الاطلاع على أداء وعمولات مندوب آخر.');
    }

    const [invoices, commissions, leadsCount] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          salesRepId: profile.userId,
          branchId: { in: scope.branchFilterIds },
          invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'] },
          issueDate: { gte: start, lte: end },
        },
        select: { totalAmount: true },
      }),
      prisma.salesCommission.findMany({
        where: {
          salesRepId: profile.userId,
          branchId: { in: scope.branchFilterIds },
          createdAt: { gte: start, lte: end },
        },
        select: { commissionAmount: true, status: true },
      }),
      prisma.lead.count({
        where: { assignedRepId: profile.userId, createdAt: { gte: start, lte: end } },
      }),
    ]);

    const actualRevenue = roundMoney(sumDec(invoices.map((i) => i.totalAmount)));
    const totalCommission = roundMoney(sumDec(commissions.map((c) => c.commissionAmount)));
    const target = profile.targets[0] ?? null;

    return NextResponse.json({
      profile,
      period: { year, month },
      actualCars: invoices.length,
      actualRevenue: actualRevenue.toFixed(2),
      totalCommission: totalCommission.toFixed(2),
      leadsCount,
      conversionRate: leadsCount > 0 ? Math.round((invoices.length / leadsCount) * 100) : 0,
      target,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
