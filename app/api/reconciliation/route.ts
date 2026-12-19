import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { roundMoney, toDec, toPrismaDecimal } from '@/lib/money';

const importSchema = z.object({
  action: z.literal('IMPORT'),
  branchId: z.coerce.number().int().positive().optional(),
  cashAccountId: z.coerce.number().int().positive(),
  lines: z
    .array(
      z.object({
        statementDate: z.string().min(4),
        reference: z.string().max(120).optional().nullable(),
        description: z.string().trim().min(1).max(300),
        debit: z.coerce.number().min(0).default(0),
        credit: z.coerce.number().min(0).default(0),
      })
    )
    .min(1),
});

const autoMatchSchema = z.object({
  action: z.literal('AUTO_MATCH'),
  branchId: z.coerce.number().int().positive().optional(),
  cashAccountId: z.coerce.number().int().positive(),
});

const postSchema = z.discriminatedUnion('action', [importSchema, autoMatchSchema]);

const patchSchema = z.object({
  id: z.coerce.number().int().positive(),
  action: z.enum(['MATCH', 'UNMATCH', 'IGNORE']),
  journalLineId: z.coerce.number().int().positive().optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const cashAccountIdRaw = request.nextUrl.searchParams.get('cashAccountId');
    const cashAccounts = await prisma.branchCashAccount.findMany({
      where: { branchId: { in: scope.branchFilterIds }, isActive: true },
      include: {
        branch: { select: { id: true, code: true, nameAr: true } },
        account: { select: { id: true, code: true, nameAr: true } },
      },
      orderBy: [{ branchId: 'asc' }, { id: 'asc' }],
    });

    const selectedAccount = cashAccountIdRaw
      ? cashAccounts.find((c) => c.id === parseInt(cashAccountIdRaw, 10))
      : cashAccounts.find((c) => c.type === 'BANK_ACCOUNT') ?? cashAccounts[0];

    if (!selectedAccount) {
      return NextResponse.json({
        cashAccounts,
        selectedAccountId: null,
        statementLines: [],
        journalLines: [],
        summary: { bookBalance: '0.00', statementBalance: '0.00', difference: '0.00', unmatchedCount: 0 },
      });
    }

    const [statementLines, journalLines] = await Promise.all([
      prisma.bankStatementLine.findMany({
        where: { branchId: selectedAccount.branchId, cashAccountId: selectedAccount.id },
        orderBy: [{ statementDate: 'desc' }, { id: 'desc' }],
        take: 200,
      }),
      prisma.journalLine.findMany({
        where: {
          branchId: selectedAccount.branchId,
          accountId: selectedAccount.accountId,
          journalEntry: { status: 'POSTED' },
        },
        include: {
          journalEntry: { select: { id: true, entryNumber: true, entryDate: true, reference: true, description: true } },
        },
        orderBy: { id: 'desc' },
        take: 200,
      }),
    ]);

    const matchedJlIds = new Set(
      statementLines.filter((s) => s.status === 'MATCHED' && s.matchedJournalLineId).map((s) => s.matchedJournalLineId!)
    );

    const bookBalance = roundMoney(selectedAccount.balance);
    let statementNet = toDec(0);
    let unmatchedCount = 0;
    for (const sl of statementLines) {
      // Bank statement credit increases cash/bank asset; debit decreases it
      statementNet = statementNet.plus(toDec(sl.credit)).minus(toDec(sl.debit));
      if (sl.status === 'UNMATCHED') unmatchedCount += 1;
    }
    const statementBalance = roundMoney(statementNet);
    const difference = roundMoney(bookBalance.minus(statementBalance));

    return NextResponse.json({
      cashAccounts,
      selectedAccountId: selectedAccount.id,
      statementLines,
      journalLines: journalLines.map((jl) => ({
        ...jl,
        isMatched: matchedJlIds.has(jl.id),
      })),
      summary: {
        bookBalance: bookBalance.toFixed(2),
        statementBalance: statementBalance.toFixed(2),
        difference: difference.toFixed(2),
        unmatchedCount,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = postSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const branchId = scope.activeBranchId as number;

    const cashAccount = await prisma.branchCashAccount.findFirst({
      where: { id: body.cashAccountId, branchId },
    });
    if (!cashAccount) {
      return NextResponse.json({ error: 'الحساب النقدي/البنكي غير موجود في هذا الفرع.' }, { status: 404 });
    }

    if (body.action === 'IMPORT') {
      const created = await prisma.$transaction(async (tx) => {
        const res = await tx.bankStatementLine.createMany({
          data: body.lines.map((l) => ({
            branchId,
            cashAccountId: cashAccount.id,
            statementDate: new Date(l.statementDate),
            reference: l.reference || null,
            description: l.description,
            debit: toPrismaDecimal(l.debit),
            credit: toPrismaDecimal(l.credit),
            status: 'UNMATCHED',
            createdById: scope.userId,
          })),
        });
        await logAudit(tx, {
          userId: scope.userId,
          branchId,
          action: 'IMPORT_BANK_STATEMENT',
          entity: 'BankStatementLine',
          entityId: cashAccount.id,
          after: { count: res.count },
          ipAddress: scope.ipAddress,
        });
        return res;
      });
      return NextResponse.json({ imported: created.count }, { status: 201 });
    }

    // AUTO_MATCH
    const matchedCount = await prisma.$transaction(async (tx) => {
      const unmatched = await tx.bankStatementLine.findMany({
        where: { branchId, cashAccountId: cashAccount.id, status: 'UNMATCHED' },
      });
      const alreadyMatched = await tx.bankStatementLine.findMany({
        where: { branchId, cashAccountId: cashAccount.id, status: 'MATCHED', matchedJournalLineId: { not: null } },
        select: { matchedJournalLineId: true },
      });
      const usedJlIds = new Set(alreadyMatched.map((m) => m.matchedJournalLineId!));

      const jlCandidates = await tx.journalLine.findMany({
        where: {
          branchId,
          accountId: cashAccount.accountId,
          journalEntry: { status: 'POSTED' },
        },
        include: { journalEntry: { select: { entryDate: true } } },
      });

      let count = 0;
      for (const sl of unmatched) {
        // Bank credit == Book debit; Bank debit == Book credit
        const slIn = toDec(sl.credit);
        const slOut = toDec(sl.debit);
        const slTime = sl.statementDate.getTime();

        const candidate = jlCandidates.find((jl) => {
          if (usedJlIds.has(jl.id)) return false;
          const jlDebit = toDec(jl.debit);
          const jlCredit = toDec(jl.credit);
          const amtMatch = slIn.eq(jlDebit) && slOut.eq(jlCredit);
          if (!amtMatch) return false;
          const diffDays = Math.abs(jl.journalEntry.entryDate.getTime() - slTime) / 86_400_000;
          return diffDays <= 5;
        });

        if (candidate) {
          usedJlIds.add(candidate.id);
          await tx.bankStatementLine.update({
            where: { id: sl.id },
            data: { status: 'MATCHED', matchedJournalLineId: candidate.id, matchedAt: new Date() },
          });
          count += 1;
        }
      }

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'AUTO_MATCH_BANK_STATEMENT',
        entity: 'BankStatementLine',
        entityId: cashAccount.id,
        after: { matchedCount: count },
        ipAddress: scope.ipAddress,
      });
      return count;
    });

    return NextResponse.json({ matchedCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    const body = patchSchema.parse(await request.json());

    const existing = await prisma.bankStatementLine.findFirst({
      where: { id: body.id, branchId: { in: scope.branchFilterIds } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'سطر الكشف غير موجود.' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const row = await tx.bankStatementLine.update({
        where: { id: existing.id },
        data: {
          status:
            body.action === 'MATCH'
              ? 'MATCHED'
              : body.action === 'IGNORE'
              ? 'IGNORED'
              : 'UNMATCHED',
          matchedJournalLineId: body.action === 'MATCH' ? body.journalLineId ?? null : null,
          matchedAt: body.action === 'MATCH' ? new Date() : null,
        },
      });
      await logAudit(tx, {
        userId: scope.userId,
        branchId: existing.branchId,
        action: `BANK_RECON_${body.action}`,
        entity: 'BankStatementLine',
        entityId: existing.id,
        after: { status: row.status, matchedJournalLineId: row.matchedJournalLineId },
        ipAddress: scope.ipAddress,
      });
      return row;
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
