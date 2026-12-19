import Decimal from 'decimal.js';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import {
  assertBalancedLines,
  calculateProfitMarginVat,
  roundMoney,
  toDec,
  toPrismaDecimal,
  type DecimalInput,
} from '@/lib/money';
import {
  Acc,
  getInventoryAccountForCondition,
  getSalesAccountForCondition,
  type AccountCode,
} from './constants';

export interface JournalLineInput {
  accountCode: string;
  debit?: DecimalInput;
  credit?: DecimalInput;
  description?: string;
  vehicleId?: number | null;
  customerId?: number | null;
  supplierId?: number | null;
}

export interface PreviewLine {
  accountCode: string;
  accountNameAr: string;
  debit: string;
  credit: string;
  description: string;
}

async function assertPeriodOpen(
  tx: Prisma.TransactionClient,
  date: Date,
  branchId?: number | null
): Promise<void> {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const period = await tx.accountingPeriod.findFirst({
    where: {
      year,
      month,
      isClosed: true,
      OR: branchId ? [{ branchId: null }, { branchId }] : [{ branchId: null }],
    },
  });
  if (period) {
    throw new Error(
      `الفترة المحاسبية (${year}/${month}) مغلقة ولا يمكن الترحيل فيها.`
    );
  }
}

async function resolveAccountMap(
  tx: Prisma.TransactionClient,
  codes: string[]
): Promise<Map<string, { id: number; nameAr: string; code: string }>> {
  const uniqueCodes = Array.from(new Set(codes));
  const accounts = await tx.account.findMany({
    where: { code: { in: uniqueCodes } },
    select: { id: true, code: true, nameAr: true },
  });
  const map = new Map<string, { id: number; nameAr: string; code: string }>();
  for (const a of accounts) {
    map.set(a.code, a);
  }
  for (const code of uniqueCodes) {
    if (!map.has(code)) {
      throw new Error(`الحساب المحاسبي غير موجود في الدليل: ${code}`);
    }
  }
  return map;
}

async function nextSequenceNumber(
  tx: Prisma.TransactionClient,
  prefix: string,
  branchCode: string,
  model: 'journalEntry' | 'invoice' | 'deposit' | 'payment' | 'transfer' | 'quote'
): Promise<string> {
  const year = new Date().getFullYear();
  let count = 0;
  if (model === 'journalEntry') {
    count = await tx.journalEntry.count();
  } else if (model === 'invoice') {
    count = await tx.invoice.count();
  } else if (model === 'deposit') {
    count = await tx.deposit.count();
  } else if (model === 'payment') {
    count = await tx.invoicePayment.count();
  } else if (model === 'transfer') {
    count = await tx.branchTransfer.count();
  } else if (model === 'quote') {
    count = await tx.quote.count();
  }
  const randomSuffix = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${branchCode}-${year}-${String(count + 1).padStart(4, '0')}-${randomSuffix}`;
}

export async function adjustCashAccountBalance(
  tx: Prisma.TransactionClient,
  cashAccountId: number,
  branchId: number,
  delta: Decimal
): Promise<{ accountCode: AccountCode }> {
  const ca = await tx.branchCashAccount.findUnique({
    where: { id: cashAccountId },
    include: { account: true },
  });
  if (!ca || ca.branchId !== branchId) {
    throw new Error('الصندوق أو الحساب البنكي المحدد لا ينتمي إلى هذا الفرع.');
  }
  const newBalance = roundMoney(toDec(ca.balance).plus(delta));
  if (newBalance.lt(0)) {
    throw new Error(`الرصيد غير كافٍ في ${ca.nameAr}. الرصيد المتاح: ${toDec(ca.balance).toFixed(2)}`);
  }
  await tx.branchCashAccount.update({
    where: { id: ca.id },
    data: { balance: toPrismaDecimal(newBalance) },
  });
  return { accountCode: ca.account.code as AccountCode };
}

export async function postJournalEntry(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    entryDate?: Date;
    sourceType: string;
    sourceId?: number | null;
    reference?: string | null;
    description?: string | null;
    lines: JournalLineInput[];
    createdById?: number | null;
  }
) {
  const entryDate = params.entryDate ?? new Date();
  await assertPeriodOpen(tx, entryDate, params.branchId);

  if (!params.lines || params.lines.length < 2) {
    throw new Error('يجب أن يحتوي القيد المحاسبي على سطرين على الأقل.');
  }

  const branch = await tx.branch.findUnique({
    where: { id: params.branchId },
    select: { id: true, code: true, isActive: true },
  });
  if (!branch || !branch.isActive) {
    throw new Error('الفرع غير موجود أو غير نشط.');
  }

  const { totalDebit, totalCredit } = assertBalancedLines(params.lines);
  const accMap = await resolveAccountMap(
    tx,
    params.lines.map((l) => l.accountCode)
  );

  const entryNumber = await nextSequenceNumber(tx, 'JRN', branch.code, 'journalEntry');

  return tx.journalEntry.create({
    data: {
      branchId: params.branchId,
      entryNumber,
      entryDate,
      sourceType: params.sourceType,
      sourceId: params.sourceId ?? null,
      reference: params.reference ?? null,
      description: params.description ?? null,
      totalDebit: toPrismaDecimal(totalDebit),
      totalCredit: toPrismaDecimal(totalCredit),
      status: 'POSTED',
      createdById: params.createdById ?? null,
      lines: {
        create: params.lines.map((line) => ({
          branchId: params.branchId,
          accountId: accMap.get(line.accountCode)!.id,
          vehicleId: line.vehicleId ?? null,
          customerId: line.customerId ?? null,
          supplierId: line.supplierId ?? null,
          debit: toPrismaDecimal(line.debit ?? 0),
          credit: toPrismaDecimal(line.credit ?? 0),
          description: line.description ?? null,
        })),
      },
    },
    include: {
      lines: {
        include: { account: true },
      },
    },
  });
}

/**
 * Rule 4: Posted journal entries are immutable. Corrections happen strictly via reversal.
 */
export async function reverseJournalEntry(
  tx: Prisma.TransactionClient,
  params: {
    journalEntryId: number;
    reason: string;
    createdById?: number | null;
    allowedBranchIds?: number[];
  }
) {
  const original = await tx.journalEntry.findUnique({
    where: { id: params.journalEntryId },
    include: {
      lines: {
        include: { account: true },
      },
    },
  });

  if (!original) {
    throw new Error('القيد المحاسبي غير موجود.');
  }
  if (params.allowedBranchIds && !params.allowedBranchIds.includes(original.branchId)) {
    throw new Error('غير مصرح بعكس قيد يخص فرعاً آخر.');
  }
  if (original.status === 'REVERSED') {
    throw new Error('تم عكس هذا القيد مسبقاً.');
  }

  const reversalLines: JournalLineInput[] = original.lines.map((line) => ({
    accountCode: line.account.code,
    debit: line.credit,
    credit: line.debit,
    vehicleId: line.vehicleId,
    customerId: line.customerId,
    supplierId: line.supplierId,
    description: `عكس قيد ${original.entryNumber} — ${params.reason}`,
  }));

  const reversal = await postJournalEntry(tx, {
    branchId: original.branchId,
    sourceType: 'REVERSAL',
    sourceId: original.id,
    reference: `REV-${original.entryNumber}`,
    description: `قيد عكسي للقيد ${original.entryNumber}: ${params.reason}`,
    lines: reversalLines,
    createdById: params.createdById ?? null,
  });

  await tx.journalEntry.update({
    where: { id: original.id },
    data: { status: 'REVERSED' },
  });

  await tx.journalEntry.update({
    where: { id: reversal.id },
    data: { reversedEntryId: original.id },
  });

  return reversal;
}

export async function postVehiclePurchase(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    vehicleId: number;
    vin: string;
    condition: string;
    ownershipType: string;
    purchasePrice: DecimalInput;
    vatRate?: DecimalInput;
    vatScheme?: 'STANDARD' | 'ZERO' | 'EXEMPT';
    supplierId?: number | null;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'CREDIT';
    cashAccountId?: number | null;
    createdById?: number | null;
  }
) {
  const price = roundMoney(params.purchasePrice);
  if (price.lte(0) && params.ownershipType === 'OWNED') {
    throw new Error('سعر الشراء يجب أن يكون أكبر من صفر للسيارات المملوكة.');
  }

  // Consignment vehicles don't hit owned inventory asset upon intake
  if (params.ownershipType === 'CONSIGNMENT') {
    return null;
  }

  const rate = params.vatScheme === 'STANDARD' ? toDec(params.vatRate ?? '0.15') : new Decimal(0);
  const vatAmount = roundMoney(price.times(rate));
  const totalAmount = roundMoney(price.plus(vatAmount));

  const invAccount = getInventoryAccountForCondition(params.condition);
  let creditAccount: AccountCode = Acc.AP;

  if (params.paymentMethod !== 'CREDIT') {
    if (params.cashAccountId) {
      const res = await adjustCashAccountBalance(
        tx,
        params.cashAccountId,
        params.branchId,
        totalAmount.negated()
      );
      creditAccount = res.accountCode;
    } else {
      creditAccount = params.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash;
    }
  }

  const lines: JournalLineInput[] = [
    {
      accountCode: invAccount,
      debit: price,
      vehicleId: params.vehicleId,
      supplierId: params.supplierId ?? null,
      description: `إدخال سيارة للمخزون - ${params.vin}`,
    },
  ];

  if (vatAmount.gt(0)) {
    lines.push({
      accountCode: Acc.VATInput,
      debit: vatAmount,
      vehicleId: params.vehicleId,
      supplierId: params.supplierId ?? null,
      description: `ضريبة مدخلات شراء سيارة - ${params.vin}`,
    });
  }

  lines.push({
    accountCode: creditAccount,
    credit: totalAmount,
    vehicleId: params.vehicleId,
    supplierId: params.supplierId ?? null,
    description:
      params.paymentMethod === 'CREDIT'
        ? `استحقاق مورد شراء سيارة - ${params.vin}`
        : `سداد شراء سيارة - ${params.vin}`,
  });

  const branch = await tx.branch.findUnique({ where: { id: params.branchId } });
  const invNumber = await nextSequenceNumber(tx, 'PUR', branch?.code || 'BR', 'invoice');

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'PURCHASE',
    sourceId: params.vehicleId,
    reference: invNumber,
    description: `قيد شراء سيارة ${params.vin}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const purchaseInvoice = await tx.invoice.create({
    data: {
      branchId: params.branchId,
      invoiceNumber: invNumber,
      invoiceType: 'PURCHASE',
      zatcaSubType: 'B2B_STANDARD',
      paymentMethod: params.paymentMethod,
      vehicleId: params.vehicleId,
      supplierId: params.supplierId ?? null,
      cashAccountId: params.cashAccountId ?? null,
      subtotal: toPrismaDecimal(price),
      vatRate: new Prisma.Decimal(rate.toFixed(4)),
      vatAmount: toPrismaDecimal(vatAmount),
      totalAmount: toPrismaDecimal(totalAmount),
      vatScheme: params.vatScheme ?? 'STANDARD',
      paidAmount: params.paymentMethod === 'CREDIT' ? toPrismaDecimal(0) : toPrismaDecimal(totalAmount),
      status: params.paymentMethod === 'CREDIT' ? 'POSTED' : 'PAID',
      zatcaStatus: 'CLEARED',
      journalEntryId: journal.id,
      createdById: params.createdById ?? null,
    },
  });

  return { journal, purchaseInvoice };
}

export async function postVehicleExpense(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    vehicleId: number;
    category: string;
    description: string;
    amount: DecimalInput;
    vatRate?: DecimalInput;
    isCapitalized?: boolean;
    cashAccountId?: number | null;
    paymentMethod?: 'CASH' | 'BANK_TRANSFER';
    createdById?: number | null;
  }
) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: params.vehicleId } });
  if (!vehicle) throw new Error('السيارة غير موجودة.');
  if (vehicle.branchId !== params.branchId) {
    throw new Error('السيارة لا تتبع لهذا الفرع.');
  }
  if (vehicle.status === 'SOLD') {
    throw new Error('لا يمكن إضافة مصروفات على سيارة مباعة.');
  }

  const netAmount = roundMoney(params.amount);
  if (netAmount.lte(0)) throw new Error('مبلغ المصروف يجب أن يكون أكبر من صفر.');

  const rate = toDec(params.vatRate ?? '0');
  const vatAmount = roundMoney(netAmount.times(rate));
  const totalAmount = roundMoney(netAmount.plus(vatAmount));
  const isCapitalized = params.isCapitalized !== false;

  let creditAccount: AccountCode = params.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash;
  if (params.cashAccountId) {
    const res = await adjustCashAccountBalance(
      tx,
      params.cashAccountId,
      params.branchId,
      totalAmount.negated()
    );
    creditAccount = res.accountCode;
  }

  const debitAccount = isCapitalized
    ? getInventoryAccountForCondition(vehicle.condition)
    : Acc.NonCapTransportExp;

  const lines: JournalLineInput[] = [
    {
      accountCode: debitAccount,
      debit: netAmount,
      vehicleId: vehicle.id,
      description: `${isCapitalized ? 'رسملة مصروف' : 'مصروف'} (${params.category}) - ${vehicle.vin}`,
    },
  ];

  if (vatAmount.gt(0)) {
    lines.push({
      accountCode: Acc.VATInput,
      debit: vatAmount,
      vehicleId: vehicle.id,
      description: `ضريبة مدخلات مصروف سيارة - ${vehicle.vin}`,
    });
  }

  lines.push({
    accountCode: creditAccount,
    credit: totalAmount,
    vehicleId: vehicle.id,
    description: `سداد مصروف سيارة - ${vehicle.vin}`,
  });

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'EXPENSE',
    sourceId: vehicle.id,
    reference: `EXP-${vehicle.vin}`,
    description: params.description,
    lines,
    createdById: params.createdById ?? null,
  });

  const expense = await tx.vehicleExpense.create({
    data: {
      branchId: params.branchId,
      vehicleId: vehicle.id,
      category: params.category,
      description: params.description,
      amount: toPrismaDecimal(netAmount),
      vatAmount: toPrismaDecimal(vatAmount),
      isCapitalized,
      cashAccountId: params.cashAccountId ?? null,
      journalEntryId: journal.id,
      createdById: params.createdById ?? null,
    },
  });

  if (isCapitalized) {
    const updatedCap = roundMoney(toDec(vehicle.capitalizedExpenses).plus(netAmount));
    await tx.vehicle.update({
      where: { id: vehicle.id },
      data: { capitalizedExpenses: toPrismaDecimal(updatedCap) },
    });
  }

  return { expense, journal };
}

export async function postDeposit(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    vehicleId: number;
    customerId: number;
    amount: DecimalInput;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'POS';
    cashAccountId?: number | null;
    notes?: string;
    receivedById?: number | null;
  }
) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: params.vehicleId } });
  if (!vehicle) throw new Error('السيارة غير موجودة.');
  if (vehicle.branchId !== params.branchId) throw new Error('السيارة لا تتبع لهذا الفرع.');
  if (vehicle.status !== 'AVAILABLE') {
    throw new Error('لا يمكن حجز سيارة حالتها الحالية ليست متاحة (AVAILABLE).');
  }

  const amount = roundMoney(params.amount);
  if (amount.lte(0)) throw new Error('مبلغ العربون يجب أن يكون أكبر من صفر.');

  let debitAccount: AccountCode = params.paymentMethod === 'CASH' ? Acc.Cash : Acc.Bank;
  if (params.cashAccountId) {
    const res = await adjustCashAccountBalance(tx, params.cashAccountId, params.branchId, amount);
    debitAccount = res.accountCode;
  }

  const branch = await tx.branch.findUnique({ where: { id: params.branchId } });
  const receiptNumber = await nextSequenceNumber(tx, 'DEP', branch?.code || 'BR', 'deposit');

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'DEPOSIT',
    sourceId: vehicle.id,
    reference: receiptNumber,
    description: `سند قبض عربون حجز سيارة ${vehicle.vin}`,
    lines: [
      {
        accountCode: debitAccount,
        debit: amount,
        vehicleId: vehicle.id,
        customerId: params.customerId,
        description: `استلام عربون حجز - ${vehicle.vin}`,
      },
      {
        accountCode: Acc.CustomerDeposits,
        credit: amount,
        vehicleId: vehicle.id,
        customerId: params.customerId,
        description: `عربون عميل معلق - ${vehicle.vin}`,
      },
    ],
    createdById: params.receivedById ?? null,
  });

  const deposit = await tx.deposit.create({
    data: {
      branchId: params.branchId,
      receiptNumber,
      vehicleId: vehicle.id,
      customerId: params.customerId,
      amount: toPrismaDecimal(amount),
      paymentMethod: params.paymentMethod,
      cashAccountId: params.cashAccountId ?? null,
      status: 'ACTIVE',
      journalEntryId: journal.id,
      notes: params.notes ?? null,
      receivedById: params.receivedById ?? null,
    },
  });

  await tx.vehicle.update({
    where: { id: vehicle.id },
    data: { status: 'RESERVED' },
  });

  return { deposit, journal };
}

export interface SaleCalculationResult {
  subtotal: Decimal;
  vatRate: Decimal;
  vatAmount: Decimal;
  totalAmount: Decimal;
  marginBase: Decimal | null;
  depositApplied: Decimal;
  netPayableAfterDeposit: Decimal;
  costSnapshot: Decimal;
  netProfit: Decimal;
  zatcaSubType: 'B2B_STANDARD' | 'B2C_SIMPLIFIED';
  lines: JournalLineInput[];
}

export function computeSaleAccounting(params: {
  vehicle: {
    id: number;
    vin: string;
    condition: string;
    ownershipType: string;
    consignorId: number | null;
    consignmentFeeType: string | null;
    consignmentFeeValue: Prisma.Decimal | null;
    originalPurchasePrice: Prisma.Decimal;
    capitalizedExpenses: Prisma.Decimal;
  };
  customer: {
    id: number;
    taxId: string | null;
    customerType: string;
  } | null;
  salePrice: DecimalInput; // For STANDARD/ZERO/EXEMPT: tax-exclusive price. For PROFIT_MARGIN: VAT-inclusive agreed selling price.
  vatScheme: 'STANDARD' | 'PROFIT_MARGIN' | 'ZERO' | 'EXEMPT';
  vatRate?: DecimalInput;
  paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'CREDIT' | 'FINANCING';
  cashAccountCode?: AccountCode;
  activeDepositAmount?: DecimalInput;
}): SaleCalculationResult {
  const inputPrice = roundMoney(params.salePrice);
  if (inputPrice.lte(0)) throw new Error('سعر البيع يجب أن يكون أكبر من صفر.');

  const originalPurchase = roundMoney(params.vehicle.originalPurchasePrice);
  const capExpenses = roundMoney(params.vehicle.capitalizedExpenses);
  const totalBookCost = roundMoney(originalPurchase.plus(capExpenses));
  const depositApplied = roundMoney(params.activeDepositAmount ?? 0);

  let subtotal = inputPrice;
  let vatRate = new Decimal(0);
  let vatAmount = new Decimal(0);
  let totalAmount = inputPrice;
  let marginBase: Decimal | null = null;

  if (params.vatScheme === 'PROFIT_MARGIN') {
    if (params.vehicle.condition !== 'USED') {
      throw new Error('آلية ضريبة هامش الربح متاحة للسيارات المستعملة المؤهلة فقط.');
    }
    vatRate = toDec(params.vatRate ?? '0.15');
    const pm = calculateProfitMarginVat(inputPrice, originalPurchase, vatRate);
    marginBase = pm.marginBase;
    vatAmount = pm.vatAmount;
    subtotal = pm.netRevenue;
    totalAmount = inputPrice;
  } else if (params.vatScheme === 'STANDARD') {
    vatRate = toDec(params.vatRate ?? '0.15');
    vatAmount = roundMoney(subtotal.times(vatRate));
    totalAmount = roundMoney(subtotal.plus(vatAmount));
  } else {
    vatRate = new Decimal(0);
    vatAmount = new Decimal(0);
    totalAmount = subtotal;
  }

  if (depositApplied.gt(totalAmount)) {
    throw new Error('قيمة العربون المخصوم أكبر من إجمالي الفاتورة.');
  }

  const netPayableAfterDeposit = roundMoney(totalAmount.minus(depositApplied));
  const isB2B = !!(params.customer?.taxId && params.customer.taxId.trim().length === 15);
  const zatcaSubType: 'B2B_STANDARD' | 'B2C_SIMPLIFIED' = isB2B
    ? 'B2B_STANDARD'
    : 'B2C_SIMPLIFIED';

  let receivableAccount: AccountCode;
  if (params.paymentMethod === 'CREDIT') {
    receivableAccount = Acc.AR;
  } else if (params.paymentMethod === 'FINANCING') {
    receivableAccount = Acc.FinanceReceivable;
  } else {
    receivableAccount =
      params.cashAccountCode ?? (params.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash);
  }

  const lines: JournalLineInput[] = [];

  if (netPayableAfterDeposit.gt(0)) {
    lines.push({
      accountCode: receivableAccount,
      debit: netPayableAfterDeposit,
      vehicleId: params.vehicle.id,
      customerId: params.customer?.id ?? null,
      description: `مستحق بيع سيارة ${params.vehicle.vin}`,
    });
  }

  if (depositApplied.gt(0)) {
    lines.push({
      accountCode: Acc.CustomerDeposits,
      debit: depositApplied,
      vehicleId: params.vehicle.id,
      customerId: params.customer?.id ?? null,
      description: `تصفية عربون حجز سيارة ${params.vehicle.vin}`,
    });
  }

  let netProfit: Decimal;

  if (params.vehicle.ownershipType === 'CONSIGNMENT') {
    // Consignment sale: Showroom recognizes commission revenue; remaining proceeds owed to consignor
    const feeVal = toDec(params.vehicle.consignmentFeeValue ?? 0);
    const commissionIncome =
      params.vehicle.consignmentFeeType === 'PERCENTAGE'
        ? roundMoney(subtotal.times(feeVal).div(100))
        : roundMoney(feeVal);

    const payableToOwner = roundMoney(subtotal.minus(commissionIncome));
    if (payableToOwner.lt(0)) {
      throw new Error('عمولة الأمانة تتجاوز سعر البيع.');
    }

    lines.push({
      accountCode: Acc.ConsignmentCommissionRev,
      credit: commissionIncome,
      vehicleId: params.vehicle.id,
      customerId: params.customer?.id ?? null,
      description: `عمولة بيع سيارة أمانة - ${params.vehicle.vin}`,
    });

    if (payableToOwner.gt(0)) {
      lines.push({
        accountCode: Acc.ConsignorsPayable,
        credit: payableToOwner,
        vehicleId: params.vehicle.id,
        customerId: params.vehicle.consignorId ?? null,
        description: `مستحق مالك سيارة الأمانة - ${params.vehicle.vin}`,
      });
    }

    if (vatAmount.gt(0)) {
      lines.push({
        accountCode: Acc.VATOutput,
        credit: vatAmount,
        vehicleId: params.vehicle.id,
        description: `ضريبة مخرجات بيع سيارة أمانة - ${params.vehicle.vin}`,
      });
    }

    netProfit = commissionIncome;
  } else {
    const salesAccount = getSalesAccountForCondition(params.vehicle.condition);
    const invAccount = getInventoryAccountForCondition(params.vehicle.condition);

    lines.push({
      accountCode: salesAccount,
      credit: subtotal,
      vehicleId: params.vehicle.id,
      customerId: params.customer?.id ?? null,
      description: `إيراد بيع سيارة ${params.vehicle.vin}`,
    });

    if (vatAmount.gt(0)) {
      lines.push({
        accountCode: Acc.VATOutput,
        credit: vatAmount,
        vehicleId: params.vehicle.id,
        description:
          params.vatScheme === 'PROFIT_MARGIN'
            ? `ضريبة هامش الربح - ${params.vehicle.vin}`
            : `ضريبة مخرجات 15% - ${params.vehicle.vin}`,
      });
    }

    if (totalBookCost.gt(0)) {
      lines.push({
        accountCode: Acc.COGS,
        debit: totalBookCost,
        vehicleId: params.vehicle.id,
        description: `تكلفة مبيعات سيارة ${params.vehicle.vin}`,
      });
      lines.push({
        accountCode: invAccount,
        credit: totalBookCost,
        vehicleId: params.vehicle.id,
        description: `إخراج مخزون سيارة ${params.vehicle.vin}`,
      });
    }

    netProfit = roundMoney(subtotal.minus(totalBookCost));
  }

  return {
    subtotal,
    vatRate,
    vatAmount,
    totalAmount,
    marginBase,
    depositApplied,
    netPayableAfterDeposit,
    costSnapshot: totalBookCost,
    netProfit,
    zatcaSubType,
    lines,
  };
}

export async function postSaleInvoice(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    vehicleId: number;
    customerId?: number | null;
    salesRepId?: number | null;
    salePrice: DecimalInput;
    vatScheme: 'STANDARD' | 'PROFIT_MARGIN' | 'ZERO' | 'EXEMPT';
    vatRate?: DecimalInput;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'CREDIT' | 'FINANCING';
    cashAccountId?: number | null;
    applyDepositId?: number | null;
    tradeInAppraisalId?: number | null;
    addOns?: Array<{ productId: number; price?: DecimalInput }>;
    commissionRate?: DecimalInput;
    createdById?: number | null;
  }
) {
  const vehicle = await tx.vehicle.findUnique({ where: { id: params.vehicleId } });
  if (!vehicle) throw new Error('السيارة غير موجودة.');
  if (vehicle.branchId !== params.branchId) {
    throw new Error('السيارة لا تتبع لهذا الفرع ولا يمكن بيعها منه.');
  }
  if (vehicle.status !== 'AVAILABLE' && vehicle.status !== 'RESERVED') {
    throw new Error(`السيارة غير متاحة للبيع حالياً (الحالة: ${vehicle.status}).`);
  }

  let customer: { id: number; taxId: string | null; customerType: string } | null = null;
  if (params.customerId) {
    customer = await tx.customer.findUnique({
      where: { id: params.customerId },
      select: { id: true, taxId: true, customerType: true },
    });
    if (!customer) throw new Error('العميل المحدد غير موجود.');
  }

  let activeDeposit: { id: number; amount: Prisma.Decimal; customerId: number } | null = null;
  if (params.applyDepositId) {
    activeDeposit = await tx.deposit.findUnique({
      where: { id: params.applyDepositId },
      select: { id: true, amount: true, customerId: true },
    });
  } else {
    activeDeposit = await tx.deposit.findFirst({
      where: {
        vehicleId: vehicle.id,
        branchId: params.branchId,
        status: 'ACTIVE',
      },
      select: { id: true, amount: true, customerId: true },
    });
  }

  let cashAccountCode: AccountCode | undefined;
  const preliminaryCashImpact =
    params.paymentMethod === 'CASH' || params.paymentMethod === 'BANK_TRANSFER';

  const calc = computeSaleAccounting({
    vehicle,
    customer,
    salePrice: params.salePrice,
    vatScheme: params.vatScheme,
    vatRate: params.vatRate,
    paymentMethod: params.paymentMethod,
    cashAccountCode: params.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash,
    activeDepositAmount: activeDeposit?.amount ?? 0,
  });

  // Resolve optional F&I / Add-On products inside the same transaction
  const resolvedAddOns: Array<{
    productId: number;
    accountCode: string;
    nameAr: string;
    price: Decimal;
    vatAmount: Decimal;
    totalAmount: Decimal;
  }> = [];
  let addOnsSubtotal = new Decimal(0);
  let addOnsVat = new Decimal(0);
  if (params.addOns && params.addOns.length > 0) {
    const productIds = params.addOns.map((a) => a.productId);
    const products = await tx.addOnProduct.findMany({
      where: { id: { in: productIds }, isActive: true },
    });
    const prodMap = new Map(products.map((p) => [p.id, p]));
    for (const item of params.addOns) {
      const prod = prodMap.get(item.productId);
      if (!prod) continue;
      const price = roundMoney(item.price !== undefined ? item.price : prod.defaultPrice);
      if (price.lte(0)) continue;
      const vatAmt = roundMoney(price.times(toDec(prod.vatRate)));
      const totalAmt = roundMoney(price.plus(vatAmt));
      addOnsSubtotal = addOnsSubtotal.plus(price);
      addOnsVat = addOnsVat.plus(vatAmt);
      resolvedAddOns.push({
        productId: prod.id,
        accountCode: prod.accountCode || Acc.AddOnAndFiRevenue,
        nameAr: prod.nameAr,
        price,
        vatAmount: vatAmt,
        totalAmount: totalAmt,
      });
    }
  }
  const addOnsTotal = roundMoney(addOnsSubtotal.plus(addOnsVat));

  // Resolve optional approved Trade-In appraisal to net against invoice
  let tradeInValue = new Decimal(0);
  let tradeInRecord: { id: number; vin: string; make: string; model: string; year: number; mileage: number } | null = null;
  if (params.tradeInAppraisalId) {
    const appraisal = await tx.tradeInAppraisal.findUnique({
      where: { id: params.tradeInAppraisalId },
    });
    if (!appraisal || appraisal.branchId !== params.branchId) {
      throw new Error('طلب تقييم الاستبدال غير موجود في هذا الفرع.');
    }
    if (appraisal.status !== 'APPROVED') {
      throw new Error('يجب اعتماد تقييم الاستبدال قبل تطبيقه في فاتورة البيع.');
    }
    tradeInValue = roundMoney(appraisal.approvedValue ?? appraisal.estimatedValue);
    tradeInRecord = appraisal;
  }

  const combinedSubtotal = roundMoney(calc.subtotal.plus(addOnsSubtotal));
  const combinedVat = roundMoney(calc.vatAmount.plus(addOnsVat));
  const combinedTotal = roundMoney(calc.totalAmount.plus(addOnsTotal));
  const netCashPayable = roundMoney(
    Decimal.max(0, combinedTotal.minus(calc.depositApplied).minus(tradeInValue))
  );

  // Adjust debit line (cash/bank/AR/finance) to account for add-ons and trade-in
  const debitAccountDefault =
    params.paymentMethod === 'CREDIT'
      ? Acc.AR
      : params.paymentMethod === 'FINANCING'
      ? Acc.FinanceReceivable
      : params.paymentMethod === 'BANK_TRANSFER'
      ? Acc.Bank
      : Acc.Cash;

  if (calc.lines[0]) {
    calc.lines[0].debit = netCashPayable;
    if (netCashPayable.lte(0)) {
      calc.lines.shift();
    }
  }

  for (const addOn of resolvedAddOns) {
    calc.lines.push({
      accountCode: addOn.accountCode,
      credit: addOn.price,
      vehicleId: vehicle.id,
      customerId: customer?.id ?? null,
      description: `إضافة/تمويل: ${addOn.nameAr}`,
    });
    if (addOn.vatAmount.gt(0)) {
      calc.lines.push({
        accountCode: Acc.VATOutput,
        credit: addOn.vatAmount,
        vehicleId: vehicle.id,
        customerId: customer?.id ?? null,
        description: `ضريبة إضافة: ${addOn.nameAr}`,
      });
    }
  }

  let createdTradeInVehicleId: number | null = null;
  if (tradeInRecord && tradeInValue.gt(0)) {
    const tiVehicle = await tx.vehicle.create({
      data: {
        branchId: params.branchId,
        vin: tradeInRecord.vin.toUpperCase(),
        make: tradeInRecord.make,
        model: tradeInRecord.model,
        year: tradeInRecord.year,
        mileage: tradeInRecord.mileage,
        condition: 'USED',
        ownershipType: 'OWNED',
        originalPurchasePrice: toPrismaDecimal(tradeInValue),
        capitalizedExpenses: toPrismaDecimal(0),
        status: 'AVAILABLE',
        notes: `مستلمة عن طريق استبدال في فاتورة بيع (Trade-In #${tradeInRecord.id})`,
      },
    });
    createdTradeInVehicleId = tiVehicle.id;
    calc.lines.push({
      accountCode: Acc.UsedInventory,
      debit: tradeInValue,
      vehicleId: tiVehicle.id,
      customerId: customer?.id ?? null,
      description: `سيارة استبدال ${tradeInRecord.make} ${tradeInRecord.model} (${tradeInRecord.vin})`,
    });
  }

  if (preliminaryCashImpact && params.cashAccountId && netCashPayable.gt(0)) {
    const res = await adjustCashAccountBalance(
      tx,
      params.cashAccountId,
      params.branchId,
      netCashPayable
    );
    cashAccountCode = res.accountCode;
    // Update debit account code in calc lines if cashAccount mapped to a different code
    if (calc.lines[0] && cashAccountCode !== debitAccountDefault) {
      calc.lines[0].accountCode = cashAccountCode;
    }
  }

  const branch = await tx.branch.findUnique({ where: { id: params.branchId } });
  const invoiceNumber = await nextSequenceNumber(tx, 'INV', branch?.code || 'BR', 'invoice');

  const invoiceType =
    params.paymentMethod === 'CREDIT'
      ? 'SALE_CREDIT'
      : params.paymentMethod === 'FINANCING'
      ? 'SALE_FINANCE'
      : 'SALE_CASH';

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'SALE',
    sourceId: vehicle.id,
    reference: invoiceNumber,
    description: `فاتورة بيع سيارة ${vehicle.make} ${vehicle.model} (${vehicle.vin})`,
    lines: calc.lines,
    createdById: params.createdById ?? null,
  });

  const paidAmount =
    params.paymentMethod === 'CASH' || params.paymentMethod === 'BANK_TRANSFER'
      ? combinedTotal
      : roundMoney(calc.depositApplied.plus(tradeInValue));

  const status = paidAmount.gte(combinedTotal)
    ? 'PAID'
    : paidAmount.gt(0)
    ? 'PARTIALLY_PAID'
    : 'POSTED';

  const invoice = await tx.invoice.create({
    data: {
      branchId: params.branchId,
      invoiceNumber,
      invoiceType,
      zatcaSubType: calc.zatcaSubType,
      paymentMethod: params.paymentMethod,
      vehicleId: vehicle.id,
      customerId: customer?.id ?? null,
      salesRepId: params.salesRepId ?? null,
      cashAccountId: params.cashAccountId ?? null,
      depositApplied: toPrismaDecimal(calc.depositApplied),
      subtotal: toPrismaDecimal(combinedSubtotal),
      vatRate: new Prisma.Decimal(calc.vatRate.toFixed(4)),
      vatAmount: toPrismaDecimal(combinedVat),
      totalAmount: toPrismaDecimal(combinedTotal),
      vatScheme: params.vatScheme,
      marginBase: calc.marginBase ? toPrismaDecimal(calc.marginBase) : null,
      costSnapshot: toPrismaDecimal(calc.costSnapshot),
      netProfit: toPrismaDecimal(calc.netProfit),
      paidAmount: toPrismaDecimal(paidAmount),
      status,
      zatcaStatus: 'PENDING',
      journalEntryId: journal.id,
      createdById: params.createdById ?? null,
    },
  });

  if (resolvedAddOns.length > 0) {
    await tx.invoiceAddOn.createMany({
      data: resolvedAddOns.map((a) => ({
        invoiceId: invoice.id,
        productId: a.productId,
        price: toPrismaDecimal(a.price),
        vatAmount: toPrismaDecimal(a.vatAmount),
        totalAmount: toPrismaDecimal(a.totalAmount),
      })),
    });
  }

  if (tradeInRecord && createdTradeInVehicleId) {
    await tx.tradeInAppraisal.update({
      where: { id: tradeInRecord.id },
      data: {
        status: 'CONVERTED_TO_INVENTORY',
        createdVehicleId: createdTradeInVehicleId,
        appliedInvoiceId: invoice.id,
        approvedById: params.createdById ?? null,
      },
    });
  }

  await tx.vehicle.update({
    where: { id: vehicle.id },
    data: { status: 'SOLD' },
  });

  if (activeDeposit) {
    await tx.deposit.update({
      where: { id: activeDeposit.id },
      data: {
        status: 'APPLIED',
        appliedInvoiceId: invoice.id,
      },
    });
  }

  const commRate = toDec(params.commissionRate ?? 0);
  if (params.salesRepId && commRate.gt(0)) {
    const commissionAmount = roundMoney(calc.subtotal.times(commRate));
    if (commissionAmount.gt(0)) {
      const commJournal = await postJournalEntry(tx, {
        branchId: params.branchId,
        sourceType: 'COMMISSION',
        sourceId: invoice.id,
        reference: `COMM-${invoiceNumber}`,
        description: `استحقاق عمولة بيع للفاتورة ${invoiceNumber}`,
        lines: [
          {
            accountCode: Acc.CommissionExp,
            debit: commissionAmount,
            vehicleId: vehicle.id,
            description: `عمولة مندوب - ${invoiceNumber}`,
          },
          {
            accountCode: Acc.AccruedCommissions,
            credit: commissionAmount,
            vehicleId: vehicle.id,
            description: `عمولات مستحقة الدفع - ${invoiceNumber}`,
          },
        ],
        createdById: params.createdById ?? null,
      });

      await tx.salesCommission.create({
        data: {
          branchId: params.branchId,
          invoiceId: invoice.id,
          salesRepId: params.salesRepId,
          vehicleId: vehicle.id,
          saleAmount: toPrismaDecimal(calc.subtotal),
          commissionRate: new Prisma.Decimal(commRate.toFixed(4)),
          commissionAmount: toPrismaDecimal(commissionAmount),
          status: 'PENDING',
          journalEntryId: commJournal.id,
        },
      });
    }
  }

  return { invoice, journal };
}

export async function postCreditOrDebitNote(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    originalInvoiceId: number;
    noteType: 'CREDIT_NOTE' | 'DEBIT_NOTE';
    reason: string;
    amount?: DecimalInput; // Optional partial adjustment; defaults to full invoice return for CREDIT_NOTE
    cashAccountId?: number | null;
    createdById?: number | null;
  }
) {
  const orig = await tx.invoice.findUnique({
    where: { id: params.originalInvoiceId },
    include: { vehicle: true, customer: true },
  });
  if (!orig) throw new Error('الفاتورة الأصلية غير موجودة.');
  if (orig.branchId !== params.branchId) {
    throw new Error('الفاتورة الأصلية تتبع لفرع آخر.');
  }
  if (!['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'].includes(orig.invoiceType)) {
    throw new Error('يمكن إصدار إشعار دائن أو مدين لفواتير المبيعات فقط.');
  }

  const isCredit = params.noteType === 'CREDIT_NOTE';
  const branch = await tx.branch.findUnique({ where: { id: params.branchId } });
  const noteNumber = await nextSequenceNumber(
    tx,
    isCredit ? 'CRN' : 'DBN',
    branch?.code || 'BR',
    'invoice'
  );

  const noteSubtotal = params.amount ? roundMoney(params.amount) : roundMoney(orig.subtotal);
  const vatRate = toDec(orig.vatRate);
  const noteVat =
    params.amount
      ? roundMoney(noteSubtotal.times(vatRate))
      : roundMoney(orig.vatAmount);
  const noteTotal = roundMoney(noteSubtotal.plus(noteVat));

  let settleAccount: AccountCode =
    orig.paymentMethod === 'CREDIT'
      ? Acc.AR
      : orig.paymentMethod === 'FINANCING'
      ? Acc.FinanceReceivable
      : orig.paymentMethod === 'BANK_TRANSFER'
      ? Acc.Bank
      : Acc.Cash;

  if (isCredit && params.cashAccountId && (settleAccount === Acc.Cash || settleAccount === Acc.Bank)) {
    const res = await adjustCashAccountBalance(
      tx,
      params.cashAccountId,
      params.branchId,
      noteTotal.negated()
    );
    settleAccount = res.accountCode;
  }

  const lines: JournalLineInput[] = [];
  if (isCredit) {
    lines.push({
      accountCode: Acc.SalesReturns,
      debit: noteSubtotal,
      vehicleId: orig.vehicleId,
      customerId: orig.customerId,
      description: `مردود / إشعار دائن للفاتورة ${orig.invoiceNumber}`,
    });
    if (noteVat.gt(0)) {
      lines.push({
        accountCode: Acc.VATOutput,
        debit: noteVat,
        vehicleId: orig.vehicleId,
        description: `عكس ضريبة مخرجات - ${orig.invoiceNumber}`,
      });
    }
    lines.push({
      accountCode: settleAccount,
      credit: noteTotal,
      vehicleId: orig.vehicleId,
      customerId: orig.customerId,
      description: `تسوية إشعار دائن للعميل - ${orig.invoiceNumber}`,
    });

    // Full return restores vehicle to AVAILABLE and reverses COGS
    if (!params.amount && orig.vehicle && orig.vehicle.ownershipType === 'OWNED') {
      const bookCost = roundMoney(
        toDec(orig.costSnapshot ?? 0)
      );
      if (bookCost.gt(0)) {
        const invAcc = getInventoryAccountForCondition(orig.vehicle.condition);
        lines.push({
          accountCode: invAcc,
          debit: bookCost,
          vehicleId: orig.vehicleId,
          description: `إرجاع سيارة للمخزون - ${orig.vehicle.vin}`,
        });
        lines.push({
          accountCode: Acc.COGS,
          credit: bookCost,
          vehicleId: orig.vehicleId,
          description: `عكس تكلفة مبيعات - ${orig.vehicle.vin}`,
        });
      }
      await tx.vehicle.update({
        where: { id: orig.vehicle.id },
        data: { status: 'AVAILABLE' },
      });
    }

    if (!params.amount) {
      await tx.invoice.update({
        where: { id: orig.id },
        data: { status: 'CREDITED' },
      });
    }
  } else {
    lines.push({
      accountCode: settleAccount,
      debit: noteTotal,
      vehicleId: orig.vehicleId,
      customerId: orig.customerId,
      description: `إشعار مدين إضافي على الفاتورة ${orig.invoiceNumber}`,
    });
    lines.push({
      accountCode: getSalesAccountForCondition(orig.vehicle?.condition || 'NEW'),
      credit: noteSubtotal,
      vehicleId: orig.vehicleId,
      customerId: orig.customerId,
      description: `إيراد إشعار مدين - ${orig.invoiceNumber}`,
    });
    if (noteVat.gt(0)) {
      lines.push({
        accountCode: Acc.VATOutput,
        credit: noteVat,
        vehicleId: orig.vehicleId,
        description: `ضريبة إشعار مدين - ${orig.invoiceNumber}`,
      });
    }
  }

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: isCredit ? 'CREDIT_NOTE' : 'DEBIT_NOTE',
    sourceId: orig.id,
    reference: noteNumber,
    description: `${isCredit ? 'إشعار دائن' : 'إشعار مدين'} للفاتورة ${orig.invoiceNumber}: ${params.reason}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const noteInvoice = await tx.invoice.create({
    data: {
      branchId: params.branchId,
      invoiceNumber: noteNumber,
      invoiceType: params.noteType,
      zatcaSubType: orig.zatcaSubType,
      paymentMethod: orig.paymentMethod,
      vehicleId: orig.vehicleId,
      customerId: orig.customerId,
      subtotal: toPrismaDecimal(noteSubtotal),
      vatRate: orig.vatRate,
      vatAmount: toPrismaDecimal(noteVat),
      totalAmount: toPrismaDecimal(noteTotal),
      vatScheme: orig.vatScheme,
      status: 'POSTED',
      zatcaStatus: 'PENDING',
      originalInvoiceId: orig.id,
      journalEntryId: journal.id,
      createdById: params.createdById ?? null,
    },
  });

  return { noteInvoice, journal };
}

export async function postInvoicePayment(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    invoiceId: number;
    amount: DecimalInput;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'POS';
    cashAccountId?: number | null;
    notes?: string;
    createdById?: number | null;
  }
) {
  const invoice = await tx.invoice.findUnique({ where: { id: params.invoiceId } });
  if (!invoice) throw new Error('الفاتورة غير موجودة.');
  if (invoice.branchId !== params.branchId) throw new Error('الفاتورة لا تتبع لهذا الفرع.');

  const payAmt = roundMoney(params.amount);
  if (payAmt.lte(0)) throw new Error('مبلغ الدفعة يجب أن يكون أكبر من صفر.');

  const remaining = roundMoney(toDec(invoice.totalAmount).minus(invoice.paidAmount));
  if (payAmt.gt(remaining)) {
    throw new Error(`المبلغ المدفوع (${payAmt.toFixed(2)}) يتجاوز الرصيد المتبقي (${remaining.toFixed(2)}).`);
  }

  let debitAccount: AccountCode = params.paymentMethod === 'CASH' ? Acc.Cash : Acc.Bank;
  if (params.cashAccountId) {
    const res = await adjustCashAccountBalance(tx, params.cashAccountId, params.branchId, payAmt);
    debitAccount = res.accountCode;
  }

  const creditAccount: AccountCode =
    invoice.invoiceType === 'SALE_FINANCE' ? Acc.FinanceReceivable : Acc.AR;

  const branch = await tx.branch.findUnique({ where: { id: params.branchId } });
  const receiptNumber = await nextSequenceNumber(tx, 'RCP', branch?.code || 'BR', 'payment');

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'RECEIPT',
    sourceId: invoice.id,
    reference: receiptNumber,
    description: `سند قبض تحصيل فاتورة ${invoice.invoiceNumber}`,
    lines: [
      {
        accountCode: debitAccount,
        debit: payAmt,
        customerId: invoice.customerId,
        vehicleId: invoice.vehicleId,
        description: `تحصيل نقدي/بنكي - ${invoice.invoiceNumber}`,
      },
      {
        accountCode: creditAccount,
        credit: payAmt,
        customerId: invoice.customerId,
        vehicleId: invoice.vehicleId,
        description: `سداد ذمم - ${invoice.invoiceNumber}`,
      },
    ],
    createdById: params.createdById ?? null,
  });

  const payment = await tx.invoicePayment.create({
    data: {
      branchId: params.branchId,
      invoiceId: invoice.id,
      receiptNumber,
      amount: toPrismaDecimal(payAmt),
      paymentMethod: params.paymentMethod,
      cashAccountId: params.cashAccountId ?? null,
      journalEntryId: journal.id,
      notes: params.notes ?? null,
      createdById: params.createdById ?? null,
    },
  });

  const newPaid = roundMoney(toDec(invoice.paidAmount).plus(payAmt));
  const newStatus = newPaid.gte(toDec(invoice.totalAmount)) ? 'PAID' : 'PARTIALLY_PAID';

  await tx.invoice.update({
    where: { id: invoice.id },
    data: {
      paidAmount: toPrismaDecimal(newPaid),
      status: newStatus,
    },
  });

  return { payment, journal };
}

export async function previewJournalLinesWithNames(
  lines: JournalLineInput[]
): Promise<{ lines: PreviewLine[]; totalDebit: string; totalCredit: string }> {
  const { totalDebit, totalCredit } = assertBalancedLines(lines);
  const codes = Array.from(new Set(lines.map((l) => l.accountCode)));
  const accounts = await prisma.account.findMany({
    where: { code: { in: codes } },
    select: { code: true, nameAr: true },
  });
  const nameMap = new Map(accounts.map((a) => [a.code, a.nameAr]));

  return {
    lines: lines.map((l) => ({
      accountCode: l.accountCode,
      accountNameAr: nameMap.get(l.accountCode) || l.accountCode,
      debit: roundMoney(l.debit ?? 0).toFixed(2),
      credit: roundMoney(l.credit ?? 0).toFixed(2),
      description: l.description || '',
    })),
    totalDebit: totalDebit.toFixed(2),
    totalCredit: totalCredit.toFixed(2),
  };
}
