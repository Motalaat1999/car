import Decimal from 'decimal.js';
import { Prisma } from '@prisma/client';
import {
  roundMoney,
  sumDec,
  toDec,
  toPrismaDecimal,
  type DecimalInput,
} from '@/lib/money';
import { Acc } from './constants';
import {
  adjustCashAccountBalance,
  postJournalEntry,
  type JournalLineInput,
} from './AccountingService';

/**
 * PHASE 2: Operating Expense
 * Debit: Expense account (default 5102), Debit: 1108 VAT Input (if vatAmount > 0)
 * Credit: Cash/Bank (1101/1102), AP (2101), or EmployeeCustodies (1109)
 */
export async function postOperatingExpense(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    accountCode?: string;
    supplierId?: number | null;
    description: string;
    amount: DecimalInput;
    vatAmount?: DecimalInput;
    paymentMethod: 'CASH' | 'BANK_TRANSFER' | 'CREDIT' | 'CUSTODY';
    cashAccountId?: number | null;
    custodyId?: number | null;
    costCenterId?: number | null;
    expenseDate?: Date;
    createdById?: number | null;
  }
) {
  const amount = roundMoney(params.amount);
  const vatAmount = roundMoney(params.vatAmount ?? 0);
  const totalAmount = roundMoney(amount.plus(vatAmount));
  if (amount.lte(0)) throw new Error('مبلغ المصروف يجب أن يكون أكبر من صفر.');

  const debitAccountCode = params.accountCode?.trim() || Acc.OperatingExp;
  let creditAccountCode: string = Acc.AP;

  if (params.paymentMethod === 'CASH' || params.paymentMethod === 'BANK_TRANSFER') {
    if (params.cashAccountId) {
      const cashRes = await adjustCashAccountBalance(
        tx,
        params.cashAccountId,
        params.branchId,
        totalAmount.neg()
      );
      creditAccountCode = cashRes.accountCode;
    } else {
      creditAccountCode = params.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash;
    }
  } else if (params.paymentMethod === 'CUSTODY') {
    if (!params.custodyId) throw new Error('يجب تحديد العهدة عند الصرف منها.');
    const custody = await tx.pettyCashCustody.findUnique({ where: { id: params.custodyId } });
    if (!custody || custody.branchId !== params.branchId) {
      throw new Error('العهدة غير موجودة في هذا الفرع.');
    }
    if (custody.status === 'CLOSED') {
      throw new Error('العهدة مغلقة مسبقاً ولا يمكن الصرف منها.');
    }
    const remaining = toDec(custody.issuedAmount)
      .minus(toDec(custody.settledAmount))
      .minus(toDec(custody.returnedAmount));
    if (totalAmount.gt(remaining)) {
      throw new Error(`رصيد العهدة غير كافٍ (المتبقي: ${remaining.toFixed(2)}).`);
    }
    const newSettled = roundMoney(toDec(custody.settledAmount).plus(totalAmount));
    const isClosed = newSettled.plus(toDec(custody.returnedAmount)).gte(toDec(custody.issuedAmount));
    await tx.pettyCashCustody.update({
      where: { id: custody.id },
      data: {
        settledAmount: toPrismaDecimal(newSettled),
        status: isClosed ? 'CLOSED' : 'PARTIALLY_SETTLED',
        closedAt: isClosed ? new Date() : null,
      },
    });
    creditAccountCode = Acc.EmployeeCustodies;
  }

  const lines: JournalLineInput[] = [
    {
      accountCode: debitAccountCode,
      debit: amount,
      supplierId: params.supplierId ?? null,
      description: params.description,
    },
  ];
  if (vatAmount.gt(0)) {
    lines.push({
      accountCode: Acc.VATInput,
      debit: vatAmount,
      supplierId: params.supplierId ?? null,
      description: `ضريبة مدخلات — ${params.description}`,
    });
  }
  lines.push({
    accountCode: creditAccountCode,
    credit: totalAmount,
    supplierId: params.supplierId ?? null,
    description: params.description,
  });

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    entryDate: params.expenseDate ?? new Date(),
    sourceType: 'EXPENSE',
    description: `مصروف تشغيلي: ${params.description}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const expense = await tx.operatingExpense.create({
    data: {
      branchId: params.branchId,
      accountCode: debitAccountCode,
      supplierId: params.supplierId ?? null,
      description: params.description,
      amount: toPrismaDecimal(amount),
      vatAmount: toPrismaDecimal(vatAmount),
      totalAmount: toPrismaDecimal(totalAmount),
      paymentMethod: params.paymentMethod,
      cashAccountId: params.cashAccountId ?? null,
      custodyId: params.custodyId ?? null,
      costCenterId: params.costCenterId ?? null,
      journalEntryId: journal.id,
      expenseDate: params.expenseDate ?? new Date(),
      createdById: params.createdById ?? null,
    },
  });

  return { expense, journal };
}

/**
 * PHASE 2: Receipt / Payment Voucher
 */
export async function postVoucher(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    type: 'RECEIPT' | 'PAYMENT';
    partyType: 'CUSTOMER' | 'SUPPLIER' | 'EMPLOYEE' | 'OTHER';
    customerId?: number | null;
    supplierId?: number | null;
    cashAccountId: number;
    contraAccount: string;
    amount: DecimalInput;
    description: string;
    voucherDate?: Date;
    createdById?: number | null;
  }
) {
  const amount = roundMoney(params.amount);
  if (amount.lte(0)) throw new Error('مبلغ السند يجب أن يكون أكبر من صفر.');

  const delta = params.type === 'RECEIPT' ? amount : amount.neg();
  const cashRes = await adjustCashAccountBalance(tx, params.cashAccountId, params.branchId, delta);

  const count = await tx.voucher.count();
  const prefix = params.type === 'RECEIPT' ? 'RV' : 'PV';
  const voucherNumber = `${prefix}-${new Date().getFullYear()}-${String(count + 1).padStart(5, '0')}`;

  const lines: JournalLineInput[] =
    params.type === 'RECEIPT'
      ? [
          {
            accountCode: cashRes.accountCode,
            debit: amount,
            customerId: params.customerId ?? null,
            supplierId: params.supplierId ?? null,
            description: params.description,
          },
          {
            accountCode: params.contraAccount,
            credit: amount,
            customerId: params.customerId ?? null,
            supplierId: params.supplierId ?? null,
            description: params.description,
          },
        ]
      : [
          {
            accountCode: params.contraAccount,
            debit: amount,
            customerId: params.customerId ?? null,
            supplierId: params.supplierId ?? null,
            description: params.description,
          },
          {
            accountCode: cashRes.accountCode,
            credit: amount,
            customerId: params.customerId ?? null,
            supplierId: params.supplierId ?? null,
            description: params.description,
          },
        ];

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    entryDate: params.voucherDate ?? new Date(),
    sourceType: params.type,
    reference: voucherNumber,
    description: `${params.type === 'RECEIPT' ? 'سند قبض' : 'سند صرف'} ${voucherNumber}: ${params.description}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const voucher = await tx.voucher.create({
    data: {
      branchId: params.branchId,
      voucherNumber,
      type: params.type,
      partyType: params.partyType,
      customerId: params.customerId ?? null,
      supplierId: params.supplierId ?? null,
      cashAccountId: params.cashAccountId,
      contraAccount: params.contraAccount,
      amount: toPrismaDecimal(amount),
      description: params.description,
      journalEntryId: journal.id,
      voucherDate: params.voucherDate ?? new Date(),
      createdById: params.createdById ?? null,
    },
  });

  return { voucher, journal };
}

/**
 * PHASE 2: Issue Petty Cash Custody
 * Dr 1109 EmployeeCustodies / Cr 1101 or 1102
 */
export async function postCustodyIssue(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    employeeUserId: number;
    cashAccountId: number;
    amount: DecimalInput;
    notes?: string | null;
    createdById?: number | null;
  }
) {
  const amount = roundMoney(params.amount);
  if (amount.lte(0)) throw new Error('مبلغ العهدة يجب أن يكون أكبر من صفر.');

  const cashRes = await adjustCashAccountBalance(tx, params.cashAccountId, params.branchId, amount.neg());

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'PAYMENT',
    description: `صرف عهدة موظف (#${params.employeeUserId})`,
    lines: [
      {
        accountCode: Acc.EmployeeCustodies,
        debit: amount,
        description: `صرف عهدة نقدية لموظف #${params.employeeUserId}`,
      },
      {
        accountCode: cashRes.accountCode,
        credit: amount,
        description: `صرف عهدة من الخزينة/البنك`,
      },
    ],
    createdById: params.createdById ?? null,
  });

  const custody = await tx.pettyCashCustody.create({
    data: {
      branchId: params.branchId,
      employeeUserId: params.employeeUserId,
      cashAccountId: params.cashAccountId,
      issuedAmount: toPrismaDecimal(amount),
      status: 'OPEN',
      notes: params.notes ?? null,
      journalEntryId: journal.id,
    },
  });

  return { custody, journal };
}

/**
 * PHASE 2: Return / Close Petty Cash Custody remaining cash
 * Dr 1101/1102 / Cr 1109 EmployeeCustodies
 */
export async function postCustodyClose(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    custodyId: number;
    returnAmount: DecimalInput;
    cashAccountId?: number | null;
    createdById?: number | null;
  }
) {
  const custody = await tx.pettyCashCustody.findUnique({ where: { id: params.custodyId } });
  if (!custody || custody.branchId !== params.branchId) {
    throw new Error('العهدة غير موجودة في هذا الفرع.');
  }
  if (custody.status === 'CLOSED') {
    throw new Error('العهدة مغلقة مسبقاً.');
  }

  const returnAmount = roundMoney(params.returnAmount);
  if (returnAmount.lt(0)) throw new Error('مبلغ الرد لا يمكن أن يكون سالباً.');

  const remaining = roundMoney(
    toDec(custody.issuedAmount)
      .minus(toDec(custody.settledAmount))
      .minus(toDec(custody.returnedAmount))
  );
  if (returnAmount.gt(remaining)) {
    throw new Error(`المبلغ المردود (${returnAmount.toFixed(2)}) يتجاوز المتبقي (${remaining.toFixed(2)}).`);
  }

  let journal = null;
  if (returnAmount.gt(0)) {
    const targetCashId = params.cashAccountId ?? custody.cashAccountId;
    const cashRes = await adjustCashAccountBalance(tx, targetCashId, params.branchId, returnAmount);
    journal = await postJournalEntry(tx, {
      branchId: params.branchId,
      sourceType: 'RECEIPT',
      sourceId: custody.id,
      description: `رد متبقي عهدة #${custody.id}`,
      lines: [
        {
          accountCode: cashRes.accountCode,
          debit: returnAmount,
          description: `رد متبقي عهدة #${custody.id}`,
        },
        {
          accountCode: Acc.EmployeeCustodies,
          credit: returnAmount,
          description: `إقفال/رد عهدة #${custody.id}`,
        },
      ],
      createdById: params.createdById ?? null,
    });
  }

  const newReturned = roundMoney(toDec(custody.returnedAmount).plus(returnAmount));
  const fullyClosed = toDec(custody.settledAmount).plus(newReturned).gte(toDec(custody.issuedAmount));

  const updated = await tx.pettyCashCustody.update({
    where: { id: custody.id },
    data: {
      returnedAmount: toPrismaDecimal(newReturned),
      status: fullyClosed ? 'CLOSED' : 'PARTIALLY_SETTLED',
      closedAt: fullyClosed ? new Date() : null,
    },
  });

  return { custody: updated, journal };
}

/**
 * PHASE 2: Convert approved Trade-In appraisal into a USED vehicle inventory record
 * Dr 1106 UsedInventory / Cr 1103 AR (netted against customer receivable/invoice)
 */
export async function postTradeInToInventory(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    appraisalId: number;
    approvedValue?: DecimalInput;
    invoiceId?: number | null;
    createdById?: number | null;
  }
) {
  const appraisal = await tx.tradeInAppraisal.findUnique({ where: { id: params.appraisalId } });
  if (!appraisal || appraisal.branchId !== params.branchId) {
    throw new Error('طلب تقييم الاستبدال غير موجود في هذا الفرع.');
  }
  if (appraisal.status === 'CONVERTED_TO_INVENTORY') {
    throw new Error('تم تحويل سيارة الاستبدال إلى المخزون مسبقاً.');
  }
  if (appraisal.status === 'REJECTED') {
    throw new Error('لا يمكن تحويل تقييم مرفوض.');
  }

  const value = roundMoney(params.approvedValue ?? appraisal.approvedValue ?? appraisal.estimatedValue);
  if (value.lte(0)) throw new Error('القيمة المعتمدة للاستبدال يجب أن تكون أكبر من صفر.');

  const vehicle = await tx.vehicle.create({
    data: {
      branchId: params.branchId,
      vin: appraisal.vin.toUpperCase(),
      make: appraisal.make,
      model: appraisal.model,
      year: appraisal.year,
      mileage: appraisal.mileage,
      condition: 'USED',
      ownershipType: 'OWNED',
      originalPurchasePrice: toPrismaDecimal(value),
      capitalizedExpenses: toPrismaDecimal(0),
      status: 'AVAILABLE',
      notes: `مستلمة عن طريق الاستبدال (Trade-In #${appraisal.id})`,
    },
  });

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'PURCHASE',
    sourceId: vehicle.id,
    reference: `TI-${appraisal.id}`,
    description: `استلام سيارة استبدال ${appraisal.make} ${appraisal.model} (${appraisal.vin})`,
    lines: [
      {
        accountCode: Acc.UsedInventory,
        debit: value,
        vehicleId: vehicle.id,
        customerId: appraisal.customerId,
        description: `إدخال سيارة استبدال للمخزون المستعمل`,
      },
      {
        accountCode: Acc.AR,
        credit: value,
        vehicleId: vehicle.id,
        customerId: appraisal.customerId,
        description: `خصم قيمة الاستبدال لصالح العميل`,
      },
    ],
    createdById: params.createdById ?? null,
  });

  const updated = await tx.tradeInAppraisal.update({
    where: { id: appraisal.id },
    data: {
      approvedValue: toPrismaDecimal(value),
      status: 'CONVERTED_TO_INVENTORY',
      createdVehicleId: vehicle.id,
      appliedInvoiceId: params.invoiceId ?? appraisal.appliedInvoiceId,
      approvedById: params.createdById ?? null,
    },
  });

  return { appraisal: updated, vehicle, journal };
}

/**
 * PHASE 3: Monthly Straight-Line Fixed Asset Depreciation
 * Dr 5106 DepreciationExp / Cr 1202 AccumulatedDepreciation
 */
export async function runMonthlyDepreciation(
  tx: Prisma.TransactionClient,
  params: { branchId: number; periodLabel?: string; createdById?: number | null }
) {
  const assets = await tx.fixedAsset.findMany({
    where: { branchId: params.branchId, status: 'ACTIVE' },
  });

  const lines: JournalLineInput[] = [];
  const updates: Array<{ id: number; newAcc: Decimal; fullyDep: boolean }> = [];
  let totalDep = new Decimal(0);

  for (const asset of assets) {
    const cost = toDec(asset.purchaseCost);
    const salvage = toDec(asset.salvageValue);
    const acc = toDec(asset.accumulatedDep);
    const depreciable = cost.minus(salvage);
    const remaining = depreciable.minus(acc);
    if (remaining.lte(0) || asset.usefulLifeMonths <= 0) continue;

    const monthly = roundMoney(depreciable.div(asset.usefulLifeMonths));
    const charge = monthly.gt(remaining) ? roundMoney(remaining) : monthly;
    if (charge.lte(0)) continue;

    totalDep = totalDep.plus(charge);
    const newAcc = roundMoney(acc.plus(charge));
    updates.push({
      id: asset.id,
      newAcc,
      fullyDep: newAcc.gte(depreciable),
    });

    lines.push({
      accountCode: Acc.DepreciationExp,
      debit: charge,
      description: `إهلاك شهري للأصل ${asset.assetCode} — ${asset.nameAr}`,
    });
  }

  if (totalDep.lte(0)) {
    return { assetsProcessed: 0, totalDepreciation: '0.00', journal: null };
  }

  lines.push({
    accountCode: Acc.AccumulatedDepreciation,
    credit: roundMoney(totalDep),
    description: `مجمع إهلاك الأصول الثابتة (${params.periodLabel || new Date().toISOString().slice(0, 7)})`,
  });

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'EXPENSE',
    reference: `DEP-${params.periodLabel || new Date().toISOString().slice(0, 7)}`,
    description: `قيد الإهلاك الشهري للأصول الثابتة`,
    lines,
    createdById: params.createdById ?? null,
  });

  for (const u of updates) {
    await tx.fixedAsset.update({
      where: { id: u.id },
      data: {
        accumulatedDep: toPrismaDecimal(u.newAcc),
        status: u.fullyDep ? 'FULLY_DEPRECIATED' : 'ACTIVE',
      },
    });
  }

  return {
    assetsProcessed: updates.length,
    totalDepreciation: roundMoney(totalDep).toFixed(2),
    journal,
  };
}

/**
 * PHASE 3: Post-Dated Checks
 */
export async function postPostDatedCheck(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    direction: 'RECEIVABLE' | 'PAYABLE';
    checkNumber: string;
    bankName: string;
    dueDate: Date;
    amount: DecimalInput;
    customerId?: number | null;
    supplierId?: number | null;
    createdById?: number | null;
  }
) {
  const amount = roundMoney(params.amount);
  if (amount.lte(0)) throw new Error('مبلغ الشيك يجب أن يكون أكبر من صفر.');

  const lines: JournalLineInput[] =
    params.direction === 'RECEIVABLE'
      ? [
          {
            accountCode: Acc.ChecksUnderCollection,
            debit: amount,
            customerId: params.customerId ?? null,
            description: `شيك تحت التحصيل #${params.checkNumber}`,
          },
          {
            accountCode: Acc.AR,
            credit: amount,
            customerId: params.customerId ?? null,
            description: `استلام شيك من عميل #${params.checkNumber}`,
          },
        ]
      : [
          {
            accountCode: Acc.AP,
            debit: amount,
            supplierId: params.supplierId ?? null,
            description: `إصدار شيك لمورد #${params.checkNumber}`,
          },
          {
            accountCode: Acc.ChecksPayable,
            credit: amount,
            supplierId: params.supplierId ?? null,
            description: `شيك مؤجل تحت الدفع #${params.checkNumber}`,
          },
        ];

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: params.direction === 'RECEIVABLE' ? 'RECEIPT' : 'PAYMENT',
    reference: `CHK-${params.checkNumber}`,
    description: `${params.direction === 'RECEIVABLE' ? 'استلام شيك مؤجل' : 'إصدار شيك مؤجل'} #${params.checkNumber}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const check = await tx.postDatedCheck.create({
    data: {
      branchId: params.branchId,
      direction: params.direction,
      checkNumber: params.checkNumber,
      bankName: params.bankName,
      dueDate: params.dueDate,
      amount: toPrismaDecimal(amount),
      customerId: params.customerId ?? null,
      supplierId: params.supplierId ?? null,
      status: 'PENDING',
      journalEntryId: journal.id,
    },
  });

  return { check, journal };
}

export async function clearOrBounceCheck(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    checkId: number;
    action: 'CLEAR' | 'BOUNCE';
    createdById?: number | null;
  }
) {
  const check = await tx.postDatedCheck.findUnique({ where: { id: params.checkId } });
  if (!check || check.branchId !== params.branchId) throw new Error('الشيك غير موجود.');
  if (check.status !== 'PENDING') throw new Error('تمت معالجة هذا الشيك مسبقاً.');

  const amount = roundMoney(check.amount);
  let lines: JournalLineInput[];

  if (params.action === 'CLEAR') {
    lines =
      check.direction === 'RECEIVABLE'
        ? [
            { accountCode: Acc.Bank, debit: amount, customerId: check.customerId, description: `تحصيل شيك #${check.checkNumber}` },
            { accountCode: Acc.ChecksUnderCollection, credit: amount, customerId: check.customerId, description: `إقفال شيك تحت التحصيل #${check.checkNumber}` },
          ]
        : [
            { accountCode: Acc.ChecksPayable, debit: amount, supplierId: check.supplierId, description: `صرف شيك مؤجل #${check.checkNumber}` },
            { accountCode: Acc.Bank, credit: amount, supplierId: check.supplierId, description: `سداد شيك #${check.checkNumber} من البنك` },
          ];
  } else {
    // Bounce reverses back to AR or AP
    lines =
      check.direction === 'RECEIVABLE'
        ? [
            { accountCode: Acc.AR, debit: amount, customerId: check.customerId, description: `ارتداد شيك عميل #${check.checkNumber}` },
            { accountCode: Acc.ChecksUnderCollection, credit: amount, customerId: check.customerId, description: `إلغاء شيك مرتد #${check.checkNumber}` },
          ]
        : [
            { accountCode: Acc.ChecksPayable, debit: amount, supplierId: check.supplierId, description: `إلغاء/ارتداد شيك مورد #${check.checkNumber}` },
            { accountCode: Acc.AP, credit: amount, supplierId: check.supplierId, description: `إعادة ذمة المورد #${check.checkNumber}` },
          ];
  }

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: params.action === 'CLEAR' ? 'RECEIPT' : 'REVERSAL',
    reference: `CHK-${check.checkNumber}-${params.action}`,
    description: `${params.action === 'CLEAR' ? 'تحصيل/صرف' : 'ارتداد'} شيك #${check.checkNumber}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const updated = await tx.postDatedCheck.update({
    where: { id: check.id },
    data: { status: params.action === 'CLEAR' ? 'CLEARED' : 'BOUNCED' },
  });

  return { check: updated, journal };
}

/**
 * PHASE 3: Landed Cost Allocation
 * Dr 1105/1106 (per vehicleId) / Cr 1112 ImportClearing
 */
export async function allocateLandedCost(
  tx: Prisma.TransactionClient,
  params: { branchId: number; shipmentId: number; createdById?: number | null }
) {
  const shipment = await tx.landedCostShipment.findUnique({ where: { id: params.shipmentId } });
  if (!shipment || shipment.branchId !== params.branchId) {
    throw new Error('الشحنة غير موجودة في هذا الفرع.');
  }
  if (shipment.status === 'ALLOCATED') {
    throw new Error('تم توزيع تكاليف هذه الشحنة مسبقاً.');
  }

  const vehicleIds = JSON.parse(shipment.vehicleIdsJson) as number[];
  if (!Array.isArray(vehicleIds) || vehicleIds.length === 0) {
    throw new Error('لا توجد سيارات مرتبطة بهذه الشحنة.');
  }

  const totalCost = roundMoney(
    sumDec([shipment.shippingCost, shipment.insuranceCost, shipment.customsDuty, shipment.clearanceFees])
  );
  if (totalCost.lte(0)) throw new Error('إجمالي التكلفة الواصلة يجب أن يكون أكبر من صفر.');

  const vehicles = await tx.vehicle.findMany({
    where: { id: { in: vehicleIds }, branchId: params.branchId },
  });
  if (vehicles.length === 0) throw new Error('لم يتم العثور على السيارات في هذا الفرع.');

  const totalBaseValue = sumDec(vehicles.map((v) => v.originalPurchasePrice));
  const useByValue = shipment.allocationBasis === 'BY_VALUE' && totalBaseValue.gt(0);

  let allocatedSoFar = new Decimal(0);
  const lines: JournalLineInput[] = [];
  const allocations: Array<{ vehicleId: number; amount: Decimal }> = [];

  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    const isLast = i === vehicles.length - 1;
    const share = isLast
      ? roundMoney(totalCost.minus(allocatedSoFar))
      : useByValue
      ? roundMoney(totalCost.times(toDec(v.originalPurchasePrice)).div(totalBaseValue))
      : roundMoney(totalCost.div(vehicles.length));

    allocatedSoFar = allocatedSoFar.plus(share);
    if (share.lte(0)) continue;

    allocations.push({ vehicleId: v.id, amount: share });
    lines.push({
      accountCode: v.condition === 'USED' ? Acc.UsedInventory : Acc.NewInventory,
      debit: share,
      vehicleId: v.id,
      description: `توزيع تكلفة شحنة ${shipment.shipmentNumber} — ${v.vin}`,
    });

    await tx.vehicle.update({
      where: { id: v.id },
      data: {
        capitalizedExpenses: toPrismaDecimal(toDec(v.capitalizedExpenses).plus(share)),
      },
    });
  }

  lines.push({
    accountCode: Acc.ImportClearing,
    credit: totalCost,
    description: `إقفال تكاليف استيراد شحنة ${shipment.shipmentNumber}`,
  });

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'EXPENSE',
    reference: shipment.shipmentNumber,
    description: `توزيع التكلفة الواصلة للشحنة ${shipment.shipmentNumber}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const updated = await tx.landedCostShipment.update({
    where: { id: shipment.id },
    data: { status: 'ALLOCATED', journalEntryId: journal.id },
  });

  return { shipment: updated, allocations, journal };
}

/**
 * PHASE 4: Post Payroll Run
 * Dr 5105 SalariesExp (gross)
 * Dr 2106 AccruedCommissions (merged commissions)
 * Dr 5107 EosAndGosiExp (company GOSI + monthly EOS provision)
 * Cr 2108 SalariesPayable (net)
 * Cr 2109 GosiPayable (emp + comp GOSI)
 * Cr 2110 EndOfServiceProvision (monthly EOS)
 * Cr 1109 EmployeeCustodies (loan deductions)
 */
export async function postPayrollRun(
  tx: Prisma.TransactionClient,
  params: { branchId: number; payrollRunId: number; createdById?: number | null }
) {
  const run = await tx.payrollRun.findUnique({
    where: { id: params.payrollRunId },
    include: { payslips: { include: { employee: true } } },
  });
  if (!run || run.branchId !== params.branchId) throw new Error('مسير الرواتب غير موجود.');
  if (run.status === 'POSTED' || run.status === 'PAID') {
    throw new Error('تم ترحيل مسير الرواتب مسبقاً.');
  }
  if (run.payslips.length === 0) {
    throw new Error('لا توجد قسائم رواتب في هذا المسير.');
  }

  let totalGross = new Decimal(0);
  let totalComm = new Decimal(0);
  let totalGosiEmp = new Decimal(0);
  let totalGosiComp = new Decimal(0);
  let totalEos = new Decimal(0);
  let totalLoans = new Decimal(0);
  let totalNet = new Decimal(0);

  for (const slip of run.payslips) {
    const gross = roundMoney(toDec(slip.basicSalary).plus(toDec(slip.allowances)));
    const comm = roundMoney(slip.commissionsTotal);
    const gosiEmp = roundMoney(slip.gosiDeduction);
    const gosiComp = roundMoney(gross.times(toDec(slip.employee.gosiRateComp)));
    // Standard Saudi EOS accrual: ~0.5 month basic per year for first 5 years = basic / 24 per month
    const eosMonthly = roundMoney(toDec(slip.basicSalary).div(24));
    const loan = roundMoney(slip.loanDeduction);
    const net = roundMoney(slip.netSalary);

    totalGross = totalGross.plus(gross);
    totalComm = totalComm.plus(comm);
    totalGosiEmp = totalGosiEmp.plus(gosiEmp);
    totalGosiComp = totalGosiComp.plus(gosiComp);
    totalEos = totalEos.plus(eosMonthly);
    totalLoans = totalLoans.plus(loan);
    totalNet = totalNet.plus(net);

    if (slip.employee.userId && comm.gt(0)) {
      await tx.salesCommission.updateMany({
        where: {
          branchId: params.branchId,
          salesRepId: slip.employee.userId,
          status: 'APPROVED',
        },
        data: { status: 'PAID', paidAt: new Date() },
      });
    }
  }

  const lines: JournalLineInput[] = [
    { accountCode: Acc.SalariesExp, debit: roundMoney(totalGross), description: `رواتب وبدلات ${run.year}/${run.month}` },
  ];
  if (totalComm.gt(0)) {
    lines.push({ accountCode: Acc.AccruedCommissions, debit: roundMoney(totalComm), description: `عمولات مبيعات مدمجة ${run.year}/${run.month}` });
  }
  const totalEosGosi = roundMoney(totalGosiComp.plus(totalEos));
  if (totalEosGosi.gt(0)) {
    lines.push({ accountCode: Acc.EosAndGosiExp, debit: totalEosGosi, description: `حصة الشركة تأمينات ومخصص نهاية خدمة` });
  }
  lines.push({ accountCode: Acc.SalariesPayable, credit: roundMoney(totalNet), description: `صافي رواتب مستحقة ${run.year}/${run.month}` });

  const gosiPayable = roundMoney(totalGosiEmp.plus(totalGosiComp));
  if (gosiPayable.gt(0)) {
    lines.push({ accountCode: Acc.GosiPayable, credit: gosiPayable, description: `مستحقات التأمينات الاجتماعية` });
  }
  if (totalEos.gt(0)) {
    lines.push({ accountCode: Acc.EndOfServiceProvision, credit: roundMoney(totalEos), description: `مخصص نهاية الخدمة الشهري` });
  }
  if (totalLoans.gt(0)) {
    lines.push({ accountCode: Acc.EmployeeCustodies, credit: roundMoney(totalLoans), description: `استقطاع سلف وعهد الموظفين` });
  }

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'EXPENSE',
    reference: `PAY-${run.year}-${String(run.month).padStart(2, '0')}`,
    description: `مسير رواتب ${run.year}/${run.month}`,
    lines,
    createdById: params.createdById ?? null,
  });

  const updated = await tx.payrollRun.update({
    where: { id: run.id },
    data: { status: 'POSTED', journalEntryId: journal.id },
  });

  return { payrollRun: updated, journal };
}

/**
 * PHASE 5: Year-End Closing
 * Zeroes out all REVENUE (4xxx) and EXPENSE (5xxx) accounts into 3102 Retained Earnings
 * and closes all 12 accounting periods for the year.
 */
export async function postYearEndClosing(
  tx: Prisma.TransactionClient,
  params: { branchId: number; year: number; createdById?: number | null }
) {
  const start = new Date(params.year, 0, 1, 0, 0, 0, 0);
  const end = new Date(params.year, 11, 31, 23, 59, 59, 999);

  const grouped = await tx.journalLine.groupBy({
    by: ['accountId'],
    where: {
      branchId: params.branchId,
      journalEntry: { entryDate: { gte: start, lte: end } },
      account: { type: { in: ['REVENUE', 'EXPENSE'] } },
    },
    _sum: { debit: true, credit: true },
  });

  if (grouped.length === 0) {
    throw new Error(`لا توجد حركات إيرادات أو مصروفات لإقفال سنة ${params.year}.`);
  }

  const accountIds = grouped.map((g) => g.accountId);
  const accounts = await tx.account.findMany({ where: { id: { in: accountIds } } });
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const lines: JournalLineInput[] = [];
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  for (const g of grouped) {
    const acc = accMap.get(g.accountId);
    if (!acc) continue;
    const net = roundMoney(toDec(g._sum.credit).minus(toDec(g._sum.debit)));
    if (net.isZero()) continue;
    if (net.gt(0)) {
      lines.push({ accountCode: acc.code, debit: net, description: `إقفال ${acc.nameAr} — ${params.year}` });
      totalDebit = totalDebit.plus(net);
    } else {
      const absNet = net.abs();
      lines.push({ accountCode: acc.code, credit: absNet, description: `إقفال ${acc.nameAr} — ${params.year}` });
      totalCredit = totalCredit.plus(absNet);
    }
  }

  const diff = roundMoney(totalDebit.minus(totalCredit));
  if (diff.gt(0)) {
    lines.push({ accountCode: Acc.RetainedEarnings, credit: diff, description: `ترحيل صافي ربح سنة ${params.year}` });
  } else if (diff.lt(0)) {
    lines.push({ accountCode: Acc.RetainedEarnings, debit: diff.abs(), description: `ترحيل صافي خسارة سنة ${params.year}` });
  }

  const journal = await postJournalEntry(tx, {
    branchId: params.branchId,
    entryDate: end,
    sourceType: 'MANUAL',
    reference: `CLOSE-${params.year}`,
    description: `قيد إقفال السنة المالية ${params.year}`,
    lines,
    createdById: params.createdById ?? null,
  });

  for (let month = 1; month <= 12; month++) {
    const existing = await tx.accountingPeriod.findFirst({
      where: { branchId: params.branchId, year: params.year, month },
    });
    if (existing) {
      await tx.accountingPeriod.update({
        where: { id: existing.id },
        data: { isClosed: true, closedAt: new Date(), closedById: params.createdById ?? null },
      });
    } else {
      await tx.accountingPeriod.create({
        data: {
          branchId: params.branchId,
          year: params.year,
          month,
          isClosed: true,
          closedAt: new Date(),
          closedById: params.createdById ?? null,
        },
      });
    }
  }

  return { year: params.year, netIncome: diff.toFixed(2), journal };
}

/**
 * PHASE 5: Realized FX Gain / Loss
 */
export async function postFxDifference(
  tx: Prisma.TransactionClient,
  params: {
    branchId: number;
    diffAmount: DecimalInput; // positive = gain, negative = loss
    contraAccount: string;
    reference: string;
    createdById?: number | null;
  }
) {
  const diff = roundMoney(params.diffAmount);
  if (diff.isZero()) return null;

  const lines: JournalLineInput[] = diff.gt(0)
    ? [
        { accountCode: params.contraAccount, debit: diff, description: `ربح فرق عملة ${params.reference}` },
        { accountCode: Acc.FxGain, credit: diff, description: `أرباح فروق عملة ${params.reference}` },
      ]
    : [
        { accountCode: Acc.FxLoss, debit: diff.abs(), description: `خسائر فروق عملة ${params.reference}` },
        { accountCode: params.contraAccount, credit: diff.abs(), description: `خسارة فرق عملة ${params.reference}` },
      ];

  return postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'MANUAL',
    reference: `FX-${params.reference}`,
    description: `فروق صرف عملة محققة — ${params.reference}`,
    lines,
    createdById: params.createdById ?? null,
  });
}

/**
 * PHASE 5: Annual Zakat Provision
 * Dr 5109 ZakatExp / Cr 2111 ZakatAndWhtPayable
 */
export async function postZakatProvision(
  tx: Prisma.TransactionClient,
  params: { branchId: number; year: number; zakatAmount: DecimalInput; createdById?: number | null }
) {
  const amount = roundMoney(params.zakatAmount);
  if (amount.lte(0)) throw new Error('مبلغ مخصص الزكاة يجب أن يكون أكبر من صفر.');

  return postJournalEntry(tx, {
    branchId: params.branchId,
    sourceType: 'EXPENSE',
    reference: `ZAKAT-${params.year}`,
    description: `مخصص الزكاة الشرعية لعام ${params.year} (2.5%)`,
    lines: [
      { accountCode: Acc.ZakatExp, debit: amount, description: `مصروف الزكاة ${params.year}` },
      { accountCode: Acc.ZakatAndWhtPayable, credit: amount, description: `مخصص الزكاة المستحق ${params.year}` },
    ],
    createdById: params.createdById ?? null,
  });
}
