import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { Prisma as PrismaRuntime } from '@prisma/client';
import Decimal from 'decimal.js';
import { postSaleInvoice } from '@/lib/accounting/AccountingService';
import {
  allocateLandedCost,
  clearOrBounceCheck,
  postCustodyClose,
  postCustodyIssue,
  postOperatingExpense,
  postPayrollRun,
  postPostDatedCheck,
  postYearEndClosing,
  postZakatProvision,
  runMonthlyDepreciation,
} from '@/lib/accounting/ErpAccountingService';
import { roundMoney, toDec } from '@/lib/money';

function createFullErpMockTx() {
  const accountSpecs: Array<[string, string, string, string]> = [
    ['1101', 'الصندوق', 'ASSET', 'DEBIT'],
    ['1102', 'البنك', 'ASSET', 'DEBIT'],
    ['1103', 'العملاء', 'ASSET', 'DEBIT'],
    ['1104', 'بنوك التمويل', 'ASSET', 'DEBIT'],
    ['1105', 'مخزون الجديدة', 'ASSET', 'DEBIT'],
    ['1106', 'مخزون المستعملة', 'ASSET', 'DEBIT'],
    ['1107', 'في الطريق', 'ASSET', 'DEBIT'],
    ['1108', 'ضريبة مدخلات', 'ASSET', 'DEBIT'],
    ['1109', 'عهد الموظفين', 'ASSET', 'DEBIT'],
    ['1110', 'شيكات تحت التحصيل', 'ASSET', 'DEBIT'],
    ['1112', 'تكاليف استيراد قيد التسوية', 'ASSET', 'DEBIT'],
    ['1202', 'مجمع الإهلاك', 'ASSET', 'CREDIT'],
    ['2101', 'الموردون', 'LIABILITY', 'CREDIT'],
    ['2102', 'عربون العملاء', 'LIABILITY', 'CREDIT'],
    ['2103', 'ملاك الأمانة', 'LIABILITY', 'CREDIT'],
    ['2104', 'ضريبة مخرجات', 'LIABILITY', 'CREDIT'],
    ['2106', 'عمولات مستحقة', 'LIABILITY', 'CREDIT'],
    ['2107', 'شيكات مؤجلة للدفع', 'LIABILITY', 'CREDIT'],
    ['2108', 'رواتب مستحقة', 'LIABILITY', 'CREDIT'],
    ['2109', 'التأمينات المستحقة', 'LIABILITY', 'CREDIT'],
    ['2110', 'مخصص نهاية الخدمة', 'LIABILITY', 'CREDIT'],
    ['2111', 'مخصص الزكاة', 'LIABILITY', 'CREDIT'],
    ['3102', 'الأرباح المبقاة', 'EQUITY', 'CREDIT'],
    ['4101', 'مبيعات جديدة', 'REVENUE', 'CREDIT'],
    ['4102', 'مبيعات مستعملة', 'REVENUE', 'CREDIT'],
    ['4105', 'إيرادات الإضافات والتمويل', 'REVENUE', 'CREDIT'],
    ['5101', 'تكلفة السيارات المباعة', 'EXPENSE', 'DEBIT'],
    ['5102', 'مصروفات تشغيلية', 'EXPENSE', 'DEBIT'],
    ['5103', 'مصروف عمولات', 'EXPENSE', 'DEBIT'],
    ['5106', 'مصروف الإهلاك', 'EXPENSE', 'DEBIT'],
    ['5107', 'مصروف نهاية الخدمة والتأمينات', 'EXPENSE', 'DEBIT'],
    ['5109', 'مصروف الزكاة', 'EXPENSE', 'DEBIT'],
  ];

  const accounts = accountSpecs.map(([code, nameAr, type, normalSide], idx) => ({
    id: idx + 1,
    code,
    nameAr,
    type,
    normalSide,
  }));
  const accountById = new Map(accounts.map((a) => [a.id, a]));

  let nextId = 100;
  const journalEntries: Array<{ id: number; totalDebit: PrismaRuntime.Decimal; totalCredit: PrismaRuntime.Decimal }> = [];
  const journalLines: Array<{ accountId: number; debit: PrismaRuntime.Decimal; credit: PrismaRuntime.Decimal; branchId: number }> = [];

  const vehicles = new Map<number, Record<string, unknown>>([
    [
      1,
      {
        id: 1,
        branchId: 1,
        vin: '1HGCM82633A004352',
        make: 'تويوتا',
        model: 'كامري',
        year: 2026,
        condition: 'NEW',
        ownershipType: 'OWNED',
        originalPurchasePrice: new PrismaRuntime.Decimal('100000.00'),
        capitalizedExpenses: new PrismaRuntime.Decimal('0.00'),
        status: 'AVAILABLE',
        consignorId: null,
      },
    ],
  ]);

  const cashAccounts = new Map<number, Record<string, unknown>>([
    [1, { id: 1, branchId: 1, accountId: 1, balance: new PrismaRuntime.Decimal('500000.00'), account: accounts[0] }],
    [2, { id: 2, branchId: 1, accountId: 2, balance: new PrismaRuntime.Decimal('1000000.00'), account: accounts[1] }],
  ]);

  const custodies = new Map<number, Record<string, unknown>>();
  const checks = new Map<number, Record<string, unknown>>();
  const fixedAssets = [
    {
      id: 1,
      branchId: 1,
      assetCode: 'FA-01',
      nameAr: 'جهاز فحص',
      purchaseCost: new PrismaRuntime.Decimal('24000.00'),
      salvageValue: new PrismaRuntime.Decimal('0.00'),
      usefulLifeMonths: 24,
      accumulatedDep: new PrismaRuntime.Decimal('0.00'),
      status: 'ACTIVE',
    },
  ];
  const shipments = new Map<number, Record<string, unknown>>([
    [
      1,
      {
        id: 1,
        branchId: 1,
        shipmentNumber: 'SHP-01',
        shippingCost: new PrismaRuntime.Decimal('3000.00'),
        insuranceCost: new PrismaRuntime.Decimal('500.00'),
        customsDuty: new PrismaRuntime.Decimal('5000.00'),
        clearanceFees: new PrismaRuntime.Decimal('1500.00'),
        allocationBasis: 'BY_VALUE',
        status: 'OPEN',
        vehicleIdsJson: '[1]',
      },
    ],
  ]);
  const payrollRuns = new Map<number, Record<string, unknown>>([
    [
      1,
      {
        id: 1,
        branchId: 1,
        year: 2026,
        month: 12,
        status: 'DRAFT',
        payslips: [
          {
            id: 1,
            employeeId: 1,
            basicSalary: new PrismaRuntime.Decimal('8000.00'),
            allowances: new PrismaRuntime.Decimal('2000.00'),
            commissionsTotal: new PrismaRuntime.Decimal('500.00'),
            gosiDeduction: new PrismaRuntime.Decimal('975.00'),
            loanDeduction: new PrismaRuntime.Decimal('250.00'),
            netSalary: new PrismaRuntime.Decimal('9275.00'),
            employee: {
              id: 1,
              userId: 4,
              gosiRateComp: new PrismaRuntime.Decimal('0.1175'),
            },
          },
        ],
      },
    ],
  ]);

  const tx = {
    accountingPeriod: { findFirst: vi.fn(async () => null), updateMany: vi.fn(async () => ({ count: 0 })) },
    branch: { findUnique: vi.fn(async () => ({ id: 1, code: 'RYD-01', nameAr: 'الرياض', isActive: true })) },
    customer: { findUnique: vi.fn(async () => ({ id: 1, taxId: null, customerType: 'INDIVIDUAL' })) },
    account: {
      findMany: vi.fn(async (args?: { where?: { code?: { in?: string[] } } }) => {
        const codes = args?.where?.code?.in;
        return codes ? accounts.filter((a) => codes.includes(a.code)) : accounts;
      }),
    },
    branchCashAccount: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => cashAccounts.get(where.id) ?? null),
      findFirst: vi.fn(async () => cashAccounts.get(1)!),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: { balance: unknown } }) => {
        const updated = { ...cashAccounts.get(where.id)!, balance: data.balance };
        cashAccounts.set(where.id, updated);
        return updated;
      }),
    },
    vehicle: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => vehicles.get(where.id) ?? null),
      findMany: vi.fn(async ({ where }: { where: { id: { in: number[] } } }) =>
        where.id.in.map((id) => vehicles.get(id)).filter(Boolean)
      ),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = nextId++;
        const v = { id, ...data };
        vehicles.set(id, v);
        return v;
      }),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const current = vehicles.get(where.id)!;
        const capInc = (data.capitalizedExpenses as { increment?: PrismaRuntime.Decimal } | undefined)?.increment;
        const nextCap = capInc
          ? toDec(current.capitalizedExpenses as string).plus(toDec(capInc))
          : data.capitalizedExpenses ?? current.capitalizedExpenses;
        const updated = { ...current, ...data, capitalizedExpenses: nextCap };
        vehicles.set(where.id, updated);
        return updated;
      }),
    },
    addOnProduct: {
      findMany: vi.fn(async () => [
        { id: 1, code: 'TINT-01', nameAr: 'تظليل حراري', defaultPrice: new PrismaRuntime.Decimal('1000.00'), vatRate: new PrismaRuntime.Decimal('0.15'), accountCode: '4105' },
      ]),
    },
    invoiceAddOn: { createMany: vi.fn(async () => ({ count: 1 })) },
    tradeInAppraisal: {
      findUnique: vi.fn(async () => ({
        id: 1,
        branchId: 1,
        vin: '2T1BURHE5JC099887',
        make: 'تويوتا',
        model: 'كورولا',
        year: 2021,
        mileage: 64000,
        status: 'APPROVED',
        estimatedValue: new PrismaRuntime.Decimal('40000.00'),
        approvedValue: new PrismaRuntime.Decimal('40000.00'),
      })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: 1, ...data })),
    },
    deposit: { findFirst: vi.fn(async () => null) },
    invoice: {
      count: vi.fn(async () => 0),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: nextId++, ...data })),
    },
    salesCommission: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: nextId++, ...data })),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    operatingExpense: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: nextId++, ...data })),
    },
    pettyCashCustody: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = nextId++;
        const c = { id, settledAmount: new PrismaRuntime.Decimal('0.00'), returnedAmount: new PrismaRuntime.Decimal('0.00'), ...data };
        custodies.set(id, c);
        return c;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => custodies.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const updated = { ...custodies.get(where.id)!, ...data };
        custodies.set(where.id, updated);
        return updated;
      }),
    },
    fixedAsset: {
      findMany: vi.fn(async () => fixedAssets),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => ({ id: where.id, ...data })),
    },
    postDatedCheck: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = nextId++;
        const c = { id, ...data };
        checks.set(id, c);
        return c;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => checks.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const updated = { ...checks.get(where.id)!, ...data };
        checks.set(where.id, updated);
        return updated;
      }),
    },
    landedCostShipment: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => shipments.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => ({ id: where.id, ...data })),
    },
    payrollRun: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => payrollRuns.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => ({ id: where.id, ...data })),
    },
    employeeLoan: { findMany: vi.fn(async () => []) },
    journalEntry: {
      count: vi.fn(async () => journalEntries.length),
      create: vi.fn(async ({ data }: { data: { totalDebit: PrismaRuntime.Decimal; totalCredit: PrismaRuntime.Decimal; lines: { create: Array<Record<string, unknown>> } } }) => {
        const id = nextId++;
        const entry = { id, totalDebit: data.totalDebit, totalCredit: data.totalCredit };
        journalEntries.push(entry);
        for (const l of data.lines.create) {
          journalLines.push({
            accountId: l.accountId as number,
            debit: l.debit as PrismaRuntime.Decimal,
            credit: l.credit as PrismaRuntime.Decimal,
            branchId: l.branchId as number,
          });
        }
        return entry;
      }),
    },
    journalLine: {
      groupBy: vi.fn(async () => {
        const sums = new Map<number, { debit: Decimal; credit: Decimal }>();
        for (const l of journalLines) {
          const prev = sums.get(l.accountId) ?? { debit: new Decimal(0), credit: new Decimal(0) };
          sums.set(l.accountId, {
            debit: prev.debit.plus(toDec(l.debit)),
            credit: prev.credit.plus(toDec(l.credit)),
          });
        }
        return Array.from(sums.entries()).map(([accountId, s]) => ({
          accountId,
          _sum: { debit: new PrismaRuntime.Decimal(s.debit.toFixed(2)), credit: new PrismaRuntime.Decimal(s.credit.toFixed(2)) },
        }));
      }),
    },
  };

  return { tx: tx as unknown as Prisma.TransactionClient, journalEntries, journalLines, accountById, accounts };
}

describe('Comprehensive ERP Accounting Cycles Balance Check', () => {
  it('maintains strict double-entry & trial balance across Trade-In, Add-ons, Expense, Custody, Depreciation, Checks, Landed Cost, Payroll, Zakat, and Year-End Closing', async () => {
    const { tx, journalEntries, journalLines, accountById } = createFullErpMockTx();

    // 1. Landed Cost Allocation on Vehicle 1
    await allocateLandedCost(tx, { branchId: 1, shipmentId: 1, createdById: 1 });

    // 2. Sale with Trade-In + Add-On
    await postSaleInvoice(tx, {
      branchId: 1,
      vehicleId: 1,
      customerId: 1,
      salesRepId: 4,
      salePrice: 120000,
      vatScheme: 'STANDARD',
      paymentMethod: 'CASH',
      cashAccountId: 1,
      tradeInAppraisalId: 1,
      addOns: [{ productId: 1 }],
      createdById: 1,
    });

    // 3. Operating Expense
    await postOperatingExpense(tx, {
      branchId: 1,
      description: 'إيجار المعرض الشهري',
      amount: 10000,
      vatAmount: 1500,
      paymentMethod: 'BANK_TRANSFER',
      cashAccountId: 2,
      createdById: 1,
    });

    // 4. Petty Cash Custody Issue & Close
    const custRes = await postCustodyIssue(tx, {
      branchId: 1,
      employeeUserId: 4,
      cashAccountId: 1,
      amount: 3000,
      createdById: 1,
    });
    await postCustodyClose(tx, {
      branchId: 1,
      custodyId: custRes.custody.id,
      returnAmount: 1000,
      cashAccountId: 1,
      createdById: 1,
    });

    // 5. Monthly Depreciation
    await runMonthlyDepreciation(tx, { branchId: 1, periodLabel: '2026-12', createdById: 1 });

    // 6. Post-Dated Check Issue & Clear
    const chk = await postPostDatedCheck(tx, {
      branchId: 1,
      direction: 'RECEIVABLE',
      checkNumber: 'CHK-9001',
      bankName: 'الراجحي',
      dueDate: new Date(),
      amount: 25000,
      customerId: 1,
      createdById: 1,
    });
    await clearOrBounceCheck(tx, { branchId: 1, checkId: chk.check.id, action: 'CLEAR', createdById: 1 });

    // 7. Payroll Run
    await postPayrollRun(tx, { branchId: 1, payrollRunId: 1, createdById: 1 });

    // 8. Zakat Provision
    await postZakatProvision(tx, { branchId: 1, year: 2026, zakatAmount: 2500, createdById: 1 });

    // 9. Year-End Closing
    await postYearEndClosing(tx, { branchId: 1, year: 2026, createdById: 1 });

    expect(journalEntries.length).toBeGreaterThanOrEqual(10);
    for (const je of journalEntries) {
      expect(toDec(je.totalDebit).eq(toDec(je.totalCredit))).toBe(true);
    }

    // Verify global Trial Balance Debits == Credits and Revenue/Expense zeroed out after Year-End Closing
    let sumDebit = new Decimal(0);
    let sumCredit = new Decimal(0);
    let revNet = new Decimal(0);
    let expNet = new Decimal(0);

    for (const l of journalLines) {
      sumDebit = sumDebit.plus(toDec(l.debit));
      sumCredit = sumCredit.plus(toDec(l.credit));
      const acc = accountById.get(l.accountId)!;
      if (acc.type === 'REVENUE') revNet = revNet.plus(toDec(l.credit)).minus(toDec(l.debit));
      if (acc.type === 'EXPENSE') expNet = expNet.plus(toDec(l.debit)).minus(toDec(l.credit));
    }

    expect(roundMoney(sumDebit).eq(roundMoney(sumCredit))).toBe(true);
    expect(roundMoney(revNet).eq(0)).toBe(true);
    expect(roundMoney(expNet).eq(0)).toBe(true);
  });
});
