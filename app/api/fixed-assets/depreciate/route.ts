import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { runMonthlyDepreciation } from '@/lib/accounting/ErpAccountingService';

const depreciateSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  periodLabel: z.string().trim().max(40).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const raw = depreciateSchema.parse(await request.json().catch(() => ({})));
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: raw.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const res = await runMonthlyDepreciation(tx, {
        branchId,
        periodLabel: raw.periodLabel,
        createdById: scope.userId,
      });
      if (res.journal) {
        await logAudit(tx, {
          userId: scope.userId,
          branchId,
          action: 'RUN_DEPRECIATION',
          entity: 'FixedAsset',
          entityId: res.journal.id,
          after: { assetsProcessed: res.assetsProcessed, totalDepreciation: res.totalDepreciation },
          ipAddress: scope.ipAddress,
        });
      }
      return res;
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
