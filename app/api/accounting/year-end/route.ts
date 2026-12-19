import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postYearEndClosing } from '@/lib/accounting/ErpAccountingService';

const yearEndSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  year: z.coerce.number().int().min(2020).max(2100),
});

export async function POST(request: NextRequest) {
  try {
    const body = yearEndSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await postYearEndClosing(tx, {
        branchId,
        year: body.year,
        createdById: scope.userId,
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'YEAR_END_CLOSING',
        entity: 'AccountingPeriod',
        entityId: `${branchId}-${body.year}`,
        after: { netIncome: res.netIncome },
        ipAddress: scope.ipAddress,
      });
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
