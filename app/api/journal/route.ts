import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { postJournalEntry } from '@/lib/accounting/AccountingService';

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
    const body = await request.json();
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
        reference: body.reference || 'قيد يدوي',
        description: body.description || 'قيد يومية يدوي',
        lines: body.lines || [],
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
