import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postJournalEntry } from '@/lib/accounting/AccountingService';
import type { AccountCode } from '@/lib/accounting/constants';

const manualJournalSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  entryDate: z.string().optional(),
  reference: z.string().trim().max(120).optional().default('قيد يدوي'),
  description: z.string().trim().max(400).optional().default('قيد يومية يدوي'),
  lines: z
    .array(
      z.object({
        accountCode: z.string().trim().min(2).max(20),
        debit: z.union([z.number(), z.string()]).optional().default(0),
        credit: z.union([z.number(), z.string()]).optional().default(0),
        description: z.string().max(300).optional(),
        vehicleId: z.coerce.number().int().positive().optional().nullable(),
        customerId: z.coerce.number().int().positive().optional().nullable(),
        supplierId: z.coerce.number().int().positive().optional().nullable(),
      })
    )
    .min(2),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const sourceType = request.nextUrl.searchParams.get('sourceType');
    const entries = await prisma.journalEntry.findMany({
      where: {
        branchId: { in: scope.branchFilterIds },
        ...(sourceType && sourceType !== 'ALL' ? { sourceType } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        createdBy: { select: { id: true, name: true } },
        lines: {
          include: {
            account: { select: { id: true, code: true, nameAr: true } },
            vehicle: { select: { id: true, vin: true } },
          },
        },
      },
      orderBy: [{ entryDate: 'desc' }, { id: 'desc' }],
      take: 100,
    });

    return NextResponse.json(entries);
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * POST: Create a manual balanced journal entry (Immutable once posted).
 * Note: PATCH and DELETE are intentionally omitted per Rule 4 (Immutability).
 */
export async function POST(request: NextRequest) {
  try {
    const body = manualJournalSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);

    const branchId = scope.activeBranchId as number;

    const entry = await prisma.$transaction(async (tx) => {
      const created = await postJournalEntry(tx, {
        branchId,
        entryDate: body.entryDate ? new Date(body.entryDate) : new Date(),
        sourceType: 'MANUAL',
        reference: body.reference,
        description: body.description,
        lines: body.lines.map((l) => ({ ...l, accountCode: l.accountCode as AccountCode })),
        createdById: scope.userId,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'CREATE_MANUAL_JOURNAL',
        entity: 'JournalEntry',
        entityId: created.id,
        after: { entryNumber: created.entryNumber, totalDebit: created.totalDebit.toString() },
        ipAddress: scope.ipAddress,
      });

      return created;
    });

    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
