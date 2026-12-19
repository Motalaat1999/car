import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { calculateAnnualZakat } from '@/lib/accounting/ZakatService';
import { postZakatProvision } from '@/lib/accounting/ErpAccountingService';

const postZakatSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  year: z.coerce.number().int().min(2020).max(2100),
  zakatAmount: z.coerce.number().positive(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const year = parseInt(
      request.nextUrl.searchParams.get('year') || String(new Date().getFullYear()),
      10
    );
    const calc = await calculateAnnualZakat(scope.branchFilterIds, year);
    return NextResponse.json(calc);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = postZakatSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const journal = await prisma.$transaction(async (tx) => {
      const j = await postZakatProvision(tx, {
        branchId,
        year: body.year,
        zakatAmount: body.zakatAmount,
        createdById: scope.userId,
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'POST_ZAKAT_PROVISION',
        entity: 'JournalEntry',
        entityId: j.id,
        after: { year: body.year, amount: body.zakatAmount },
        ipAddress: scope.ipAddress,
      });
      return j;
    });

    return NextResponse.json(journal, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
