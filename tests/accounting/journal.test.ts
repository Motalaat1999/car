import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import { Prisma as PrismaRuntime } from '@prisma/client';
import {
  postDeposit,
  postSaleInvoice,
  postVehicleExpense,
  postVehiclePurchase,
  reverseJournalEntry,
} from '@/lib/accounting/AccountingService';

interface MockAccount {
  id: number;
  code: string;
  nameAr: string;
}

function createInMemoryTx() {
  const accounts: MockAccount[] = [
    ['1101', 'الصندوق'],
    ['1102', 'البنك'],
    ['1103', 'العملاء'],
    ['1104', 'بنوك التمويل'],
    ['1105', 'مخزون الجديدة'],
    ['1106', 'مخزون المستعملة'],
    ['1107', 'في الطريق'],
    ['1108', 'ضريبة مدخلات'],
    ['2101', 'الموردون'],
    ['2102', 'عربون العملاء'],
    ['2103', 'ملاك الأمانة'],
    ['2104', 'ضريبة مخرجات'],
    ['2106', 'عمولات مستحقة'],
    ['4101', 'مبيعات جديدة'],
    ['4102', 'مبيعات مستعملة'],
    ['4103', 'عمولات أمانة'],
    ['5101', 'تكلفة المبيعات'],
    ['5102', 'مصروفات تشغيلية'],
    ['5103', 'مصروف عمولات'],
    ['5104', 'نقل غير مرسمل'],
  ].map(([code, nameAr], idx) => ({ id: idx + 1, code, nameAr }));

  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const vehicles = new Map<number, Record<string, unknown>>();
  const invoices = new Map<number, Record<string, unknown>>();
  const deposits = new Map<number, Record<string, unknown>>();
  const journalEntries = new Map<number, Record<string, unknown>>();
  const journalLines: Array<Record<string, unknown>> = [];
  const cashAccounts = new Map<number, Record<string, unknown>>([
    [1, { id: 1, branchId: 1, accountId: 1, balance: new PrismaRuntime.Decimal('500000.00'), account: accounts[0] }],
    [2, { id: 2, branchId: 1, accountId: 2, balance: new PrismaRuntime.Decimal('1000000.00'), account: accounts[1] }],
  ]);

  let nextId = 1;

  vehicles.set(1, {
    id: 1,
    branchId: 1,
    vin: '1HGCM82633A004352',
    make: 'تويوتا',
    model: 'كامري',
    year: 2025,
    condition: 'NEW',
    ownershipType: 'OWNED',
    originalPurchasePrice: new PrismaRuntime.Decimal('100000.00'),
    capitalizedExpenses: new PrismaRuntime.Decimal('0.00'),
    status: 'AVAILABLE',
    consignorId: null,
  });

  const tx = {
    accountingPeriod: {
      findFirst: vi.fn(async () => null),
    },
    branch: {
      findUnique: vi.fn(async () => ({ id: 1, code: 'RYD-01', nameAr: 'الرياض', isActive: true })),
    },
    customer: {
      findUnique: vi.fn(async () => ({ id: 1, taxId: null, customerType: 'INDIVIDUAL' })),
    },
    account: {
      findMany: vi.fn(async ({ where }: { where: { code: { in: string[] } } }) =>
        accounts.filter((a) => where.code.in.includes(a.code))
      ),
    },
    branchCashAccount: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => cashAccounts.get(where.id) ?? null),
      findFirst: vi.fn(async () => cashAccounts.get(1) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: { balance: unknown } }) => {
        const current = cashAccounts.get(where.id)!;
        const updated = { ...current, balance: data.balance };
        cashAccounts.set(where.id, updated);
        return updated;
      }),
    },
    vehicle: {
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => vehicles.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const current = vehicles.get(where.id)!;
        const updated = { ...current, ...data };
        vehicles.set(where.id, updated);
        return updated;
      }),
    },
    vehicleExpense: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: nextId++, ...data })),
    },
    deposit: {
      count: vi.fn(async () => deposits.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = nextId++;
        const rec = { id, ...data };
        deposits.set(id, rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => deposits.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const rec = { ...deposits.get(where.id)!, ...data };
        deposits.set(where.id, rec);
        return rec;
      }),
    },
    invoice: {
      count: vi.fn(async () => invoices.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const id = nextId++;
        const rec = { id, ...data };
        invoices.set(id, rec);
        return rec;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => invoices.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const rec = { ...invoices.get(where.id)!, ...data };
        invoices.set(where.id, rec);
        return rec;
      }),
    },
    salesCommission: {
      create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({ id: nextId++, ...data })),
    },
    journalEntry: {
      count: vi.fn(async () => journalEntries.size),
      create: vi.fn(async ({ data }: { data: Record<string, unknown> & { lines?: { create: Array<Record<string, unknown>> } } }) => {
        const id = nextId++;
        const createdLines = (data.lines?.create ?? []).map((l) => ({
          id: nextId++,
          journalEntryId: id,
          ...l,
          account: accountById.get(l.accountId as number),
        }));
        journalLines.push(...createdLines);
        const entry = {
          id,
          ...data,
          lines: createdLines,
        };
        journalEntries.set(id, entry);
        return entry;
      }),
      findUnique: vi.fn(async ({ where }: { where: { id: number } }) => journalEntries.get(where.id) ?? null),
      update: vi.fn(async ({ where, data }: { where: { id: number }; data: Record<string, unknown> }) => {
        const rec = { ...journalEntries.get(where.id)!, ...data };
        journalEntries.set(where.id, rec);
        return rec;
      }),
    },
  };

  return { tx: tx as unknown as Prisma.TransactionClient, vehicles, deposits, invoices, journalEntries, journalLines };
}

describe('AccountingService double-entry lifecycle', () => {
  it('posts purchase -> capitalized expense -> deposit -> sale -> reversal and blocks double reversal', async () => {
    const { tx, vehicles, journalEntries } = createInMemoryTx();

    // 1. Purchase vehicle (100,000 + 15% VAT = 115,000)
    const purchase = await postVehiclePurchase(tx, {
      branchId: 1,
      vehicleId: 1,
      vin: '1HGCM82633A004352',
      condition: 'NEW',
      ownershipType: 'OWNED',
      purchasePrice: '100000',
      vatRate: '0.15',
      vatScheme: 'STANDARD',
      paymentMethod: 'CREDIT',
    });
    expect(purchase).not.toBeNull();
    expect(purchase!.journal.totalDebit.toString()).toBe('115000');
    expect(purchase!.journal.totalCredit.toString()).toBe('115000');

    // 2. Capitalized expense (2,000 + 15% VAT = 2,300)
    const exp = await postVehicleExpense(tx, {
      branchId: 1,
      vehicleId: 1,
      category: 'MAINTENANCE',
      description: 'تجهيز وتلميع',
      amount: '2000',
      vatRate: '0.15',
      isCapitalized: true,
      cashAccountId: 1,
    });
    expect(exp.journal.totalDebit.toString()).toBe('2300');
    expect(String(vehicles.get(1)?.capitalizedExpenses)).toBe('2000');

    // 3. Customer deposit (10,000)
    const dep = await postDeposit(tx, {
      branchId: 1,
      vehicleId: 1,
      customerId: 1,
      amount: '10000',
      paymentMethod: 'CASH',
      cashAccountId: 1,
    });
    expect(dep.journal.totalDebit.toString()).toBe('10000');
    expect(vehicles.get(1)?.status).toBe('RESERVED');

    // 4. Sale invoice applying deposit (120,000 + 15% VAT = 138,000)
    const sale = await postSaleInvoice(tx, {
      branchId: 1,
      vehicleId: 1,
      customerId: 1,
      salePrice: '120000',
      vatScheme: 'STANDARD',
      vatRate: '0.15',
      paymentMethod: 'CASH',
      cashAccountId: 1,
      applyDepositId: dep.deposit.id as number,
    });
    expect(sale.invoice.status).toBe('PAID');
    expect(vehicles.get(1)?.status).toBe('SOLD');
    expect(sale.journal.totalDebit.toString()).toBe(sale.journal.totalCredit.toString());

    // 5. Reverse the sale journal entry
    const reversal = await reverseJournalEntry(tx, {
      journalEntryId: sale.journal.id as number,
      reason: 'خطأ في بيانات الفاتورة',
      allowedBranchIds: [1],
    });
    expect(reversal.sourceType).toBe('REVERSAL');
    expect(journalEntries.get(sale.journal.id as number)?.status).toBe('REVERSED');

    // 6. Prevent double reversal
    await expect(
      reverseJournalEntry(tx, {
        journalEntryId: sale.journal.id as number,
        reason: 'محاولة عكس مكررة',
        allowedBranchIds: [1],
      })
    ).rejects.toThrow(/مسبقاً/);

    // 7. Prevent cross-branch reversal
    await expect(
      reverseJournalEntry(tx, {
        journalEntryId: purchase!.journal.id as number,
        reason: 'محاولة غير مصرحة',
        allowedBranchIds: [2],
      })
    ).rejects.toThrow(/غير مصرح/);
  });
});
