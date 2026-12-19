import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { reverseJournalEntry } from '@/lib/accounting/AccountingService';

const reverseSchema = z.object({
  reason: z.string().trim().min(2).max(400).optional().default('تصحيح بقيد عكسي'),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);

    const { id } = await context.params;
    const journalEntryId = parseInt(id, 10);
    const raw = await request.json().catch(() => ({}));
    const body = reverseSchema.parse(raw);

    const reversal = await prisma.$transaction(async (tx) => {
      const rev = await reverseJournalEntry(tx, {
        journalEntryId,
        reason: body.reason,
        createdById: scope.userId,
        allowedBranchIds: scope.allowedBranchIds,
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: rev.branchId,
        action: 'REVERSE_JOURNAL_ENTRY',
        entity: 'JournalEntry',
        entityId: journalEntryId,
        after: { reversalEntryId: rev.id, reversalEntryNumber: rev.entryNumber },
        ipAddress: scope.ipAddress,
      });

      return rev;
    });

    return NextResponse.json(reversal, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
