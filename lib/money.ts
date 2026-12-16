import Decimal from 'decimal.js';
import { Prisma } from '@prisma/client';

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });

export type DecimalInput = Decimal | Prisma.Decimal | string | number | null | undefined;

export function toDec(value: DecimalInput): Decimal {
  if (value === null || value === undefined || value === '') {
    return new Decimal(0);
  }
  if (value instanceof Decimal) {
    return value;
  }
  return new Decimal(value.toString());
}

export function roundMoney(value: DecimalInput): Decimal {
  return toDec(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
}

export function toPrismaDecimal(value: DecimalInput): Prisma.Decimal {
  return new Prisma.Decimal(roundMoney(value).toFixed(2));
}

export function toMoneyString(value: DecimalInput): string {
  return roundMoney(value).toFixed(2);
}

export function sumDec(values: DecimalInput[]): Decimal {
  return values.reduce<Decimal>((acc, v) => acc.plus(toDec(v)), new Decimal(0));
}

export function assertBalancedLines(
  lines: Array<{ debit?: DecimalInput; credit?: DecimalInput }>
): { totalDebit: Decimal; totalCredit: Decimal } {
  let totalDebit = new Decimal(0);
  let totalCredit = new Decimal(0);

  for (const line of lines) {
    const d = roundMoney(line.debit ?? 0);
    const c = roundMoney(line.credit ?? 0);
    if (d.lt(0) || c.lt(0)) {
      throw new Error('مبالغ القيد المحاسبي لا يمكن أن تكون سالبة.');
    }
    if (d.gt(0) && c.gt(0)) {
      throw new Error('سطر القيد لا يمكن أن يحتوي على مدين ودائن في نفس الوقت.');
    }
    totalDebit = totalDebit.plus(d);
    totalCredit = totalCredit.plus(c);
  }

  if (totalDebit.lte(0)) {
    throw new Error('إجمالي القيد المحاسبي يجب أن يكون أكبر من صفر.');
  }

  if (!totalDebit.equals(totalCredit)) {
    throw new Error(
      `القيد غير متزن: إجمالي المدين (${totalDebit.toFixed(2)}) لا يساوي إجمالي الدائن (${totalCredit.toFixed(2)})`
    );
  }

  return { totalDebit, totalCredit };
}

/**
 * Computes ZATCA Profit Margin VAT for eligible used cars (tax-inclusive margin scheme).
 * Margin = max(0, sellingPrice - originalPurchasePrice)
 * VAT = Margin * (15 / 115) when sellingPrice is VAT-inclusive under margin scheme.
 * Note: Capitalized expenses do NOT alter originalPurchasePrice for margin VAT calculation.
 */
export function calculateProfitMarginVat(
  sellingPriceInput: DecimalInput,
  originalPurchasePriceInput: DecimalInput,
  vatRateInput: DecimalInput = '0.15'
): { marginBase: Decimal; vatAmount: Decimal; netRevenue: Decimal } {
  const sellingPrice = roundMoney(sellingPriceInput);
  const purchasePrice = roundMoney(originalPurchasePriceInput);
  const vatRate = toDec(vatRateInput);

  const rawMargin = sellingPrice.minus(purchasePrice);
  if (rawMargin.lte(0) || vatRate.lte(0)) {
    return {
      marginBase: new Decimal(0),
      vatAmount: new Decimal(0),
      netRevenue: sellingPrice,
    };
  }

  // Under ZATCA Margin Scheme, VAT is extracted from positive profit margin: Margin * (rate / (1 + rate))
  const vatAmount = roundMoney(rawMargin.times(vatRate).div(new Decimal(1).plus(vatRate)));
  const netRevenue = roundMoney(sellingPrice.minus(vatAmount));

  return {
    marginBase: rawMargin,
    vatAmount,
    netRevenue,
  };
}
