import Decimal from 'decimal.js';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const settleVatSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  periodLabel: z.string().trim().max(40).optional(),
  periodStart: z.string().optional(),
  periodEnd: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  salesStandard: z.union([z.number(), z.string()]).optional(),
  salesMargin: z.union([z.number(), z.string()]).optional(),
  salesZeroExempt: z.union([z.number(), z.string()]).optional(),
  purchasesTotal: z.union([z.number(), z.string()]).optional(),
});
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { Acc } from '@/lib/accounting/constants';
import { postJournalEntry, previewJournalLinesWithNames, type JournalLineInput } from '@/lib/accounting/AccountingService';
import { roundMoney, toDec, toPrismaDecimal } from '@/lib/money';
import { ReportService } from '@/lib/reports/ReportService';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const sp = request.nextUrl.searchParams;
    const now = new Date();
    const startDate = sp.get('startDate')
      ? new Date(sp.get('startDate')!)
      : new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1);
    startDate.setHours(0, 0, 0, 0);

    const endDate = sp.get('endDate') ? new Date(sp.get('endDate')!) : new Date();
    endDate.setHours(23, 59, 59, 999);

    const [specialized, vatAccounts, settledReturns] = await Promise.all([
      ReportService.getSpecializedReports({
        branchFilterIds: scope.branchFilterIds,
        startDate,
        endDate,
        role: scope.effectiveRole,
      }),
      prisma.account.findMany({
        where: { code: { in: [Acc.VATInput, Acc.VATOutput, Acc.VATPayable] } },
        include: {
          journalLines: {
            where: {
              branchId: { in: scope.branchFilterIds },
              journalEntry: { status: 'POSTED' },
            },
          },
        },
      }),
      prisma.vatReturn.findMany({
        where: scope.activeBranchId === 'ALL'
          ? undefined
          : {
              OR: [
                { branchId: { in: scope.branchFilterIds } },
                { branchId: null },
              ],
            },
        include: { branch: { select: { nameAr: true } } },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);

    const glBalances: Record<string, Decimal> = {
      [Acc.VATInput]: new Decimal(0),
      [Acc.VATOutput]: new Decimal(0),
      [Acc.VATPayable]: new Decimal(0),
    };

    for (const acc of vatAccounts) {
      let bal = new Decimal(0);
      for (const l of acc.journalLines) {
        if (acc.normalSide === 'DEBIT') {
          bal = bal.plus(toDec(l.debit)).minus(toDec(l.credit));
        } else {
          bal = bal.plus(toDec(l.credit)).minus(toDec(l.debit));
        }
      }
      glBalances[acc.code] = roundMoney(bal);
    }

    // Build settlement journal preview
    const inputBal = glBalances[Acc.VATInput];
    const outputBal = glBalances[Acc.VATOutput];
    const netVat = roundMoney(outputBal.minus(inputBal));

    const previewLines: JournalLineInput[] = [];
    if (outputBal.abs().gt(0)) {
      previewLines.push({
        accountCode: Acc.VATOutput,
        debit: outputBal.gt(0) ? outputBal : 0,
        credit: outputBal.lt(0) ? outputBal.abs() : 0,
        description: 'إقفال ضريبة المخرجات',
      });
    }
    if (inputBal.abs().gt(0)) {
      previewLines.push({
        accountCode: Acc.VATInput,
        debit: inputBal.lt(0) ? inputBal.abs() : 0,
        credit: inputBal.gt(0) ? inputBal : 0,
        description: 'إقفال ضريبة المدخلات',
      });
    }
    if (netVat.abs().gt(0)) {
      previewLines.push({
        accountCode: Acc.VATPayable,
        debit: netVat.lt(0) ? netVat.abs() : 0,
        credit: netVat.gt(0) ? netVat : 0,
        description: 'صافي ضريبة القيمة المضافة المستحقة للتسوية',
      });
    }

    const settlementPreview =
      previewLines.length >= 2 ? await previewJournalLinesWithNames(previewLines) : null;

    return NextResponse.json({
      periodSummary: specialized.vatReturn,
      openBalances: {
        vatInput: inputBal.toFixed(2),
        vatOutput: outputBal.toFixed(2),
        vatPayable: glBalances[Acc.VATPayable].toFixed(2),
        netToSettle: netVat.toFixed(2),
      },
      settlementPreview,
      settledReturns,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = settleVatSchema.parse(await request.json().catch(() => ({})));
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'ACCOUNTANT']);

    const branchId = scope.activeBranchId as number;

    const result = await prisma.$transaction(async (tx) => {
      const [inputAcc, outputAcc] = await Promise.all([
        tx.account.findUnique({ where: { code: Acc.VATInput } }),
        tx.account.findUnique({ where: { code: Acc.VATOutput } }),
      ]);
      if (!inputAcc || !outputAcc) throw new Error('حسابات الضريبة غير موجودة.');

      const [inputLines, outputLines] = await Promise.all([
        tx.journalLine.findMany({
          where: { branchId, accountId: inputAcc.id, journalEntry: { status: 'POSTED' } },
        }),
        tx.journalLine.findMany({
          where: { branchId, accountId: outputAcc.id, journalEntry: { status: 'POSTED' } },
        }),
      ]);

      let inputBal = new Decimal(0);
      for (const l of inputLines) inputBal = inputBal.plus(toDec(l.debit)).minus(toDec(l.credit));
      inputBal = roundMoney(inputBal);

      let outputBal = new Decimal(0);
      for (const l of outputLines) outputBal = outputBal.plus(toDec(l.credit)).minus(toDec(l.debit));
      outputBal = roundMoney(outputBal);

      if (inputBal.abs().lt('0.01') && outputBal.abs().lt('0.01')) {
        throw new Error('لا توجد أرصدة ضريبية مفتوحة للتسوية في هذا الفرع.');
      }

      const netVat = roundMoney(outputBal.minus(inputBal));
      const lines: JournalLineInput[] = [];

      if (outputBal.abs().gt(0)) {
        lines.push({
          accountCode: Acc.VATOutput,
          debit: outputBal.gt(0) ? outputBal : 0,
          credit: outputBal.lt(0) ? outputBal.abs() : 0,
          description: 'إقفال ضريبة المخرجات للفترة',
        });
      }
      if (inputBal.abs().gt(0)) {
        lines.push({
          accountCode: Acc.VATInput,
          debit: inputBal.lt(0) ? inputBal.abs() : 0,
          credit: inputBal.gt(0) ? inputBal : 0,
          description: 'إقفال ضريبة المدخلات للفترة',
        });
      }
      if (netVat.abs().gt(0)) {
        lines.push({
          accountCode: Acc.VATPayable,
          debit: netVat.lt(0) ? netVat.abs() : 0,
          credit: netVat.gt(0) ? netVat : 0,
          description: 'ترحيل صافي الضريبة المستحقة لحساب التسوية',
        });
      }

      const journal = await postJournalEntry(tx, {
        branchId,
        sourceType: 'VAT_SETTLEMENT',
        reference: `VAT-SET-${new Date().toISOString().split('T')[0]}`,
        description: 'إقفال وتسوية الفترة الضريبية',
        lines,
        createdById: scope.userId,
      });

      const periodStart = body.periodStart
        ? new Date(body.periodStart)
        : new Date(new Date().getFullYear(), Math.floor(new Date().getMonth() / 3) * 3, 1);
      const periodEnd = body.periodEnd ? new Date(body.periodEnd) : new Date();

      const vatReturn = await tx.vatReturn.create({
        data: {
          branchId,
          periodStart,
          periodEnd,
          totalSalesStandard: toPrismaDecimal(0),
          totalSalesMargin: toPrismaDecimal(0),
          outputVat: toPrismaDecimal(outputBal),
          totalPurchases: toPrismaDecimal(0),
          inputVat: toPrismaDecimal(inputBal),
          netVat: toPrismaDecimal(netVat),
          status: 'SETTLED',
          journalEntryId: journal.id,
          settledAt: new Date(),
          createdById: scope.userId,
        },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId,
        action: 'SETTLE_VAT_PERIOD',
        entity: 'VatReturn',
        entityId: vatReturn.id,
        after: { netVat: netVat.toFixed(2), journalEntryId: journal.id },
        ipAddress: scope.ipAddress,
      });

      return { vatReturn, journal };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
