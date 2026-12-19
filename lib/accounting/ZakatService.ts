import Decimal from 'decimal.js';
import { prisma } from '@/lib/prisma';
import { roundMoney, toDec } from '@/lib/money';

export interface ZakatCalculation {
  year: number;
  equityBase: string;
  fixedAssetsDeduction: string;
  zakatBase: string;
  zakatRate: string;
  zakatDue: string;
}

export async function calculateAnnualZakat(
  branchFilterIds: number[],
  year: number
): Promise<ZakatCalculation> {
  const endDate = new Date(year, 11, 31, 23, 59, 59, 999);

  const grouped = await prisma.journalLine.groupBy({
    by: ['accountId'],
    where: {
      branchId: { in: branchFilterIds },
      journalEntry: { entryDate: { lte: endDate } },
    },
    _sum: { debit: true, credit: true },
  });

  const accounts = await prisma.account.findMany({
    where: { id: { in: grouped.map((g) => g.accountId) } },
  });
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  let equity = new Decimal(0);
  let netIncome = new Decimal(0);
  let fixedAssetsNet = new Decimal(0);

  for (const g of grouped) {
    const acc = accMap.get(g.accountId);
    if (!acc) continue;
    const creditMinusDebit = toDec(g._sum.credit).minus(toDec(g._sum.debit));
    const debitMinusCredit = toDec(g._sum.debit).minus(toDec(g._sum.credit));

    if (acc.type === 'EQUITY') equity = equity.plus(creditMinusDebit);
    if (acc.type === 'REVENUE') netIncome = netIncome.plus(creditMinusDebit);
    if (acc.type === 'EXPENSE') netIncome = netIncome.minus(debitMinusCredit);
    if (acc.code === '1201') fixedAssetsNet = fixedAssetsNet.plus(debitMinusCredit);
    if (acc.code === '1202') fixedAssetsNet = fixedAssetsNet.minus(creditMinusDebit);
  }

  const equityBase = roundMoney(equity.plus(netIncome));
  const zakatBase = roundMoney(Decimal.max(0, equityBase.minus(Decimal.max(0, fixedAssetsNet))));
  const zakatDue = roundMoney(zakatBase.times('0.025'));

  return {
    year,
    equityBase: equityBase.toFixed(2),
    fixedAssetsDeduction: roundMoney(Decimal.max(0, fixedAssetsNet)).toFixed(2),
    zakatBase: zakatBase.toFixed(2),
    zakatRate: '0.025',
    zakatDue: zakatDue.toFixed(2),
  };
}
