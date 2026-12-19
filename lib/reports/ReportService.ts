import Decimal from 'decimal.js';
import { prisma } from '@/lib/prisma';
import { roundMoney, toDec } from '@/lib/money';
import { Acc } from '@/lib/accounting/constants';
import { UserRole } from '@/lib/auth';

export type ReportMode = 'ALL_CONSOLIDATED' | 'SINGLE_BRANCH' | 'BRANCH_COMPARISON';

export interface ReportFilterParams {
  mode: ReportMode;
  branchFilterIds: number[];
  startDate: Date;
  endDate: Date;
  asOfDate: Date;
  role: UserRole;
}

export const ReportService = {
  async generateFinancialStatements(params: ReportFilterParams) {
    const { branchFilterIds, startDate, endDate, asOfDate } = params;

    const accounts = await prisma.account.findMany({
      orderBy: { code: 'asc' },
    });

    const cashBankIds = accounts
      .filter((a) => a.code === Acc.Cash || a.code === Acc.Bank)
      .map((a) => a.id);

    const [asOfGroups, periodGroups, priorCashAgg, periodCashLines, branches, salesGroups, invVehGroups] =
      await Promise.all([
        prisma.journalLine.groupBy({
          by: ['accountId'],
          where: {
            branchId: { in: branchFilterIds },
            journalEntry: { status: 'POSTED', entryDate: { lte: asOfDate } },
          },
          _sum: { debit: true, credit: true },
        }),
        prisma.journalLine.groupBy({
          by: ['accountId'],
          where: {
            branchId: { in: branchFilterIds },
            journalEntry: { status: 'POSTED', entryDate: { gte: startDate, lte: endDate } },
          },
          _sum: { debit: true, credit: true },
        }),
        cashBankIds.length > 0
          ? prisma.journalLine.aggregate({
              where: {
                accountId: { in: cashBankIds },
                branchId: { in: branchFilterIds },
                journalEntry: { status: 'POSTED', entryDate: { lt: startDate } },
              },
              _sum: { debit: true, credit: true },
            })
          : Promise.resolve({ _sum: { debit: null, credit: null } }),
        cashBankIds.length > 0
          ? prisma.journalLine.findMany({
              where: {
                accountId: { in: cashBankIds },
                branchId: { in: branchFilterIds },
                journalEntry: { status: 'POSTED', entryDate: { gte: startDate, lte: endDate } },
              },
              select: {
                debit: true,
                credit: true,
                journalEntry: { select: { sourceType: true } },
              },
            })
          : Promise.resolve([]),
        prisma.branch.findMany({
          where: { id: { in: branchFilterIds } },
          orderBy: [{ isMain: 'desc' }, { id: 'asc' }],
        }),
        prisma.invoice.groupBy({
          by: ['branchId'],
          where: {
            branchId: { in: branchFilterIds },
            invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'] },
            status: { not: 'CREDITED' },
            issueDate: { gte: startDate, lte: endDate },
          },
          _count: { _all: true },
          _sum: { subtotal: true, netProfit: true },
        }),
        prisma.vehicle.groupBy({
          by: ['branchId'],
          where: {
            branchId: { in: branchFilterIds },
            status: { in: ['AVAILABLE', 'RESERVED', 'MAINTENANCE'] },
            ownershipType: 'OWNED',
          },
          _count: { _all: true },
          _sum: { originalPurchasePrice: true, capitalizedExpenses: true },
        }),
      ]);

    const asOfMap = new Map(asOfGroups.map((g) => [g.accountId, g._sum]));
    const periodMap = new Map(periodGroups.map((g) => [g.accountId, g._sum]));

    const trialBalance = accounts.map((acc) => {
      const sums = asOfMap.get(acc.id);
      const totalDebit = toDec(sums?.debit ?? 0);
      const totalCredit = toDec(sums?.credit ?? 0);

      const isNormalDebit = acc.normalSide === 'DEBIT';
      const netBalance = isNormalDebit
        ? totalDebit.minus(totalCredit)
        : totalCredit.minus(totalDebit);

      let tbDebit = new Decimal(0);
      let tbCredit = new Decimal(0);
      if (isNormalDebit) {
        if (netBalance.gte(0)) tbDebit = netBalance;
        else tbCredit = netBalance.abs();
      } else {
        if (netBalance.gte(0)) tbCredit = netBalance;
        else tbDebit = netBalance.abs();
      }

      return {
        id: acc.id,
        code: acc.code,
        nameAr: acc.nameAr,
        nameEn: acc.nameEn,
        type: acc.type,
        normalSide: acc.normalSide,
        debit: roundMoney(totalDebit).toFixed(2),
        credit: roundMoney(totalCredit).toFixed(2),
        tbDebit: roundMoney(tbDebit).toFixed(2),
        tbCredit: roundMoney(tbCredit).toFixed(2),
        balance: roundMoney(netBalance).toFixed(2),
      };
    });

    let totalAssets = new Decimal(0);
    let totalLiabilities = new Decimal(0);
    let totalEquityBase = new Decimal(0);
    let bsNetIncome = new Decimal(0);

    const assetsList: typeof trialBalance = [];
    const liabilitiesList: typeof trialBalance = [];
    const equityList: typeof trialBalance = [];

    for (const row of trialBalance) {
      const bal = toDec(row.balance);
      if (toDec(row.debit).eq(0) && toDec(row.credit).eq(0)) continue;

      if (row.type === 'REVENUE') {
        if (row.normalSide === 'CREDIT') bsNetIncome = bsNetIncome.plus(bal);
        else bsNetIncome = bsNetIncome.minus(bal);
      } else if (row.type === 'EXPENSE') {
        bsNetIncome = bsNetIncome.minus(bal);
      } else if (row.type === 'ASSET') {
        totalAssets = totalAssets.plus(bal);
        assetsList.push(row);
      } else if (row.type === 'LIABILITY') {
        totalLiabilities = totalLiabilities.plus(bal);
        liabilitiesList.push(row);
      } else if (row.type === 'EQUITY') {
        totalEquityBase = totalEquityBase.plus(bal);
        equityList.push(row);
      }
    }

    const totalEquity = totalEquityBase.plus(bsNetIncome);
    const isBalanced = totalAssets.minus(totalLiabilities).minus(totalEquity).abs().lt('0.01');

    const balanceSheet = {
      assets: roundMoney(totalAssets).toFixed(2),
      liabilities: roundMoney(totalLiabilities).toFixed(2),
      equity: roundMoney(totalEquity).toFixed(2),
      netIncome: roundMoney(bsNetIncome).toFixed(2),
      isBalanced,
      assetsAccounts: assetsList,
      liabilitiesAccounts: liabilitiesList,
      equityAccounts: equityList,
    };

    let periodRevenues = new Decimal(0);
    let periodExpenses = new Decimal(0);
    const incomeAccounts: Array<{
      id: number;
      code: string;
      nameAr: string;
      type: string;
      normalSide: string;
      balance: string;
    }> = [];

    for (const acc of accounts) {
      if (acc.type !== 'REVENUE' && acc.type !== 'EXPENSE') continue;

      const sums = periodMap.get(acc.id);
      const debit = toDec(sums?.debit ?? 0);
      const credit = toDec(sums?.credit ?? 0);

      const bal =
        acc.normalSide === 'CREDIT' ? credit.minus(debit) : debit.minus(credit);

      if (acc.type === 'REVENUE') {
        if (acc.normalSide === 'CREDIT') periodRevenues = periodRevenues.plus(bal);
        else periodRevenues = periodRevenues.minus(bal);
      } else {
        periodExpenses = periodExpenses.plus(bal);
      }

      incomeAccounts.push({
        id: acc.id,
        code: acc.code,
        nameAr: acc.nameAr,
        type: acc.type,
        normalSide: acc.normalSide,
        balance: roundMoney(bal).toFixed(2),
      });
    }

    const periodNetIncome = roundMoney(periodRevenues.minus(periodExpenses));

    const beginningCash = toDec(priorCashAgg._sum.debit ?? 0).minus(
      toDec(priorCashAgg._sum.credit ?? 0)
    );
    let totalInflows = new Decimal(0);
    let totalOutflows = new Decimal(0);
    const cashBySource: Record<string, { inflow: Decimal; outflow: Decimal }> = {};

    for (const line of periodCashLines) {
      const st = line.journalEntry.sourceType;
      if (!cashBySource[st]) {
        cashBySource[st] = { inflow: new Decimal(0), outflow: new Decimal(0) };
      }
      const d = toDec(line.debit);
      const c = toDec(line.credit);
      if (d.gt(0)) {
        totalInflows = totalInflows.plus(d);
        cashBySource[st].inflow = cashBySource[st].inflow.plus(d);
      }
      if (c.gt(0)) {
        totalOutflows = totalOutflows.plus(c);
        cashBySource[st].outflow = cashBySource[st].outflow.plus(c);
      }
    }

    const endingCash = beginningCash.plus(totalInflows).minus(totalOutflows);

    const cashFlow = {
      beginningCash: roundMoney(beginningCash).toFixed(2),
      totalInflows: roundMoney(totalInflows).toFixed(2),
      totalOutflows: roundMoney(totalOutflows).toFixed(2),
      netCashFlow: roundMoney(totalInflows.minus(totalOutflows)).toFixed(2),
      endingCash: roundMoney(endingCash).toFixed(2),
      breakdown: Object.entries(cashBySource).map(([sourceType, vals]) => ({
        sourceType,
        inflow: roundMoney(vals.inflow).toFixed(2),
        outflow: roundMoney(vals.outflow).toFixed(2),
      })),
    };

    const salesByBranch = new Map(salesGroups.map((s) => [s.branchId, s]));
    const vehByBranch = new Map(invVehGroups.map((v) => [v.branchId, v]));

    const branchComparison = branches.map((b) => {
      const s = salesByBranch.get(b.id);
      const v = vehByBranch.get(b.id);
      const salesTotal = toDec(s?._sum.subtotal ?? 0);
      const profitTotal = toDec(s?._sum.netProfit ?? 0);
      const inventoryValue = toDec(v?._sum.originalPurchasePrice ?? 0).plus(
        toDec(v?._sum.capitalizedExpenses ?? 0)
      );

      return {
        branchId: b.id,
        branchCode: b.code,
        branchNameAr: b.nameAr,
        salesCount: s?._count._all ?? 0,
        salesRevenue: roundMoney(salesTotal).toFixed(2),
        ...(params.role !== 'SALES_REP'
          ? {
              netProfit: roundMoney(profitTotal).toFixed(2),
              inventoryValue: roundMoney(inventoryValue).toFixed(2),
            }
          : {}),
        availableVehiclesCount: v?._count._all ?? 0,
      };
    });

    return {
      mode: params.mode,
      filters: {
        startDate: startDate.toISOString().split('T')[0],
        endDate: endDate.toISOString().split('T')[0],
        asOfDate: asOfDate.toISOString().split('T')[0],
        branchIds: branchFilterIds,
      },
      trialBalance,
      balanceSheet,
      incomeStatement: {
        totalRevenues: roundMoney(periodRevenues).toFixed(2),
        totalExpenses: roundMoney(periodExpenses).toFixed(2),
        netIncome: periodNetIncome.toFixed(2),
        accounts: incomeAccounts,
      },
      cashFlow,
      branchComparison,
    };
  },

  async getSpecializedReports(params: {
    branchFilterIds: number[];
    startDate: Date;
    endDate: Date;
    role: UserRole;
  }) {
    const { branchFilterIds, startDate, endDate, role } = params;
    const now = new Date();

    const vehicles = await prisma.vehicle.findMany({
      where: {
        branchId: { in: branchFilterIds },
        status: { not: 'SOLD' },
      },
      include: { branch: { select: { nameAr: true, code: true } } },
      orderBy: { purchaseDate: 'asc' },
    });

    const inventoryAging = vehicles.map((v) => {
      const daysInStock = Math.max(
        0,
        Math.floor((now.getTime() - new Date(v.purchaseDate).getTime()) / (1000 * 60 * 60 * 24))
      );
      const bookCost = roundMoney(toDec(v.originalPurchasePrice).plus(v.capitalizedExpenses));
      return {
        id: v.id,
        vin: v.vin,
        make: v.make,
        model: v.model,
        year: v.year,
        branchNameAr: v.branch.nameAr,
        status: v.status,
        condition: v.condition,
        purchaseDate: v.purchaseDate.toISOString(),
        daysInStock,
        isStagnant: daysInStock >= 60,
        ...(role !== 'SALES_REP' ? { bookCost: bookCost.toFixed(2) } : {}),
      };
    });

    let vinProfitability: Array<Record<string, unknown>> = [];
    if (role !== 'SALES_REP') {
      const soldInvoices = await prisma.invoice.findMany({
        where: {
          branchId: { in: branchFilterIds },
          invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'] },
          status: { not: 'CREDITED' },
          vehicleId: { not: null },
          issueDate: { gte: startDate, lte: endDate },
        },
        include: {
          branch: { select: { nameAr: true } },
          vehicle: true,
          customer: { select: { name: true } },
        },
        orderBy: { issueDate: 'desc' },
      });

      vinProfitability = soldInvoices.map((inv) => {
        const rev = toDec(inv.subtotal);
        const cost = toDec(inv.costSnapshot ?? 0);
        const profit = toDec(inv.netProfit ?? rev.minus(cost));
        const marginPct = rev.gt(0) ? profit.div(rev).times(100).toDecimalPlaces(2).toFixed(2) : '0.00';
        return {
          invoiceId: inv.id,
          invoiceNumber: inv.invoiceNumber,
          issueDate: inv.issueDate.toISOString(),
          branchNameAr: inv.branch.nameAr,
          vin: inv.vehicle?.vin || '',
          vehicleName: inv.vehicle ? `${inv.vehicle.make} ${inv.vehicle.model} ${inv.vehicle.year}` : '',
          customerName: inv.customer?.name || 'عميل نقدي',
          originalPurchasePrice: roundMoney(inv.vehicle?.originalPurchasePrice ?? 0).toFixed(2),
          capitalizedExpenses: roundMoney(inv.vehicle?.capitalizedExpenses ?? 0).toFixed(2),
          totalCost: roundMoney(cost).toFixed(2),
          saleRevenue: roundMoney(rev).toFixed(2),
          vatAmount: roundMoney(inv.vatAmount).toFixed(2),
          netProfit: roundMoney(profit).toFixed(2),
          marginPercent: marginPct,
        };
      });
    }

    const openReceivables = await prisma.invoice.findMany({
      where: {
        branchId: { in: branchFilterIds },
        invoiceType: { in: ['SALE_CREDIT', 'SALE_FINANCE'] },
        status: { in: ['POSTED', 'PARTIALLY_PAID'] },
      },
      include: {
        branch: { select: { nameAr: true } },
        customer: { select: { id: true, name: true, phone: true, customerType: true } },
      },
      orderBy: { issueDate: 'asc' },
    });

    const arAging = openReceivables.map((inv) => {
      const remaining = roundMoney(toDec(inv.totalAmount).minus(inv.paidAmount));
      const ageDays = Math.max(
        0,
        Math.floor((now.getTime() - new Date(inv.issueDate).getTime()) / (1000 * 60 * 60 * 24))
      );
      const bucket =
        ageDays <= 30 ? '0-30' : ageDays <= 60 ? '31-60' : ageDays <= 90 ? '61-90' : '90+';
      return {
        invoiceId: inv.id,
        invoiceNumber: inv.invoiceNumber,
        branchNameAr: inv.branch.nameAr,
        customerName: inv.customer?.name || 'غير محدد',
        customerType: inv.customer?.customerType || 'INDIVIDUAL',
        totalAmount: roundMoney(inv.totalAmount).toFixed(2),
        paidAmount: roundMoney(inv.paidAmount).toFixed(2),
        remainingAmount: remaining.toFixed(2),
        ageDays,
        bucket,
        issueDate: inv.issueDate.toISOString(),
      };
    });

    const periodInvoices = await prisma.invoice.findMany({
      where: {
        branchId: { in: branchFilterIds },
        issueDate: { gte: startDate, lte: endDate },
      },
    });

    let salesStandard = new Decimal(0);
    let salesMargin = new Decimal(0);
    let salesZeroExempt = new Decimal(0);
    let outputVat = new Decimal(0);
    let purchasesTotal = new Decimal(0);
    let inputVat = new Decimal(0);

    for (const inv of periodInvoices) {
      if (['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'DEBIT_NOTE'].includes(inv.invoiceType)) {
        if (inv.vatScheme === 'STANDARD') {
          salesStandard = salesStandard.plus(toDec(inv.subtotal));
        } else if (inv.vatScheme === 'PROFIT_MARGIN') {
          salesMargin = salesMargin.plus(toDec(inv.marginBase ?? 0));
        } else {
          salesZeroExempt = salesZeroExempt.plus(toDec(inv.subtotal));
        }
        outputVat = outputVat.plus(toDec(inv.vatAmount));
      } else if (inv.invoiceType === 'CREDIT_NOTE') {
        salesStandard = salesStandard.minus(toDec(inv.subtotal));
        outputVat = outputVat.minus(toDec(inv.vatAmount));
      } else if (inv.invoiceType === 'PURCHASE') {
        purchasesTotal = purchasesTotal.plus(toDec(inv.subtotal));
        inputVat = inputVat.plus(toDec(inv.vatAmount));
      }
    }

    const periodExpenses = await prisma.vehicleExpense.findMany({
      where: {
        branchId: { in: branchFilterIds },
        expenseDate: { gte: startDate, lte: endDate },
      },
    });
    for (const exp of periodExpenses) {
      purchasesTotal = purchasesTotal.plus(toDec(exp.amount));
      inputVat = inputVat.plus(toDec(exp.vatAmount));
    }

    const vatReturn = {
      salesStandard: roundMoney(salesStandard).toFixed(2),
      salesMargin: roundMoney(salesMargin).toFixed(2),
      salesZeroExempt: roundMoney(salesZeroExempt).toFixed(2),
      outputVat: roundMoney(outputVat).toFixed(2),
      purchasesTotal: roundMoney(purchasesTotal).toFixed(2),
      inputVat: roundMoney(inputVat).toFixed(2),
      netVatPayable: roundMoney(outputVat.minus(inputVat)).toFixed(2),
    };

    return {
      inventoryAging,
      vinProfitability,
      arAging,
      vatReturn,
    };
  },

  async getAccountLedger(params: {
    accountId: number;
    branchFilterIds: number[];
    startDate: Date;
    endDate: Date;
    searchQuery?: string;
  }) {
    const account = await prisma.account.findUnique({ where: { id: params.accountId } });
    if (!account) throw new Error('الحساب غير موجود.');

    const priorLines = await prisma.journalLine.findMany({
      where: {
        accountId: params.accountId,
        branchId: { in: params.branchFilterIds },
        journalEntry: {
          status: 'POSTED',
          entryDate: { lt: params.startDate },
        },
      },
      select: { debit: true, credit: true },
    });

    let priorDebit = new Decimal(0);
    let priorCredit = new Decimal(0);
    for (const l of priorLines) {
      priorDebit = priorDebit.plus(toDec(l.debit));
      priorCredit = priorCredit.plus(toDec(l.credit));
    }

    const openingBalance =
      account.normalSide === 'DEBIT'
        ? priorDebit.minus(priorCredit)
        : priorCredit.minus(priorDebit);

    const lines = await prisma.journalLine.findMany({
      where: {
        accountId: params.accountId,
        branchId: { in: params.branchFilterIds },
        journalEntry: {
          status: 'POSTED',
          entryDate: { gte: params.startDate, lte: params.endDate },
          ...(params.searchQuery
            ? {
                OR: [
                  { entryNumber: { contains: params.searchQuery, mode: 'insensitive' } },
                  { reference: { contains: params.searchQuery, mode: 'insensitive' } },
                  { description: { contains: params.searchQuery, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
      },
      include: {
        branch: { select: { nameAr: true, code: true } },
        journalEntry: true,
        vehicle: { select: { vin: true, make: true, model: true } },
        customer: { select: { name: true } },
      },
      orderBy: {
        journalEntry: { entryDate: 'asc' },
      },
    });

    let running = openingBalance;
    const formattedLines = lines.map((l) => {
      const d = toDec(l.debit);
      const c = toDec(l.credit);
      running =
        account.normalSide === 'DEBIT'
          ? running.plus(d).minus(c)
          : running.plus(c).minus(d);
      return {
        id: l.id,
        entryNumber: l.journalEntry.entryNumber,
        entryDate: l.journalEntry.entryDate.toISOString(),
        sourceType: l.journalEntry.sourceType,
        reference: l.journalEntry.reference,
        branchNameAr: l.branch.nameAr,
        description: l.description || l.journalEntry.description || '',
        vin: l.vehicle?.vin || null,
        customerName: l.customer?.name || null,
        debit: roundMoney(d).toFixed(2),
        credit: roundMoney(c).toFixed(2),
        runningBalance: roundMoney(running).toFixed(2),
      };
    });

    return {
      account,
      openingBalance: roundMoney(openingBalance).toFixed(2),
      closingBalance: roundMoney(running).toFixed(2),
      lines: formattedLines,
    };
  },
};
