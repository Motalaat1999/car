import { describe, expect, it } from 'vitest';
import {
  assertBalancedLines,
  calculateProfitMarginVat,
  roundMoney,
  sumDec,
  toMoneyString,
} from '@/lib/money';

describe('lib/money', () => {
  describe('roundMoney & sumDec', () => {
    it('avoids floating point drift when summing decimals', () => {
      const total = sumDec(['0.1', '0.2', '100.005']);
      expect(toMoneyString(total)).toBe('100.31');
      expect(roundMoney('1234.564').toFixed(2)).toBe('1234.56');
      expect(roundMoney('1234.565').toFixed(2)).toBe('1234.57');
    });
  });

  describe('assertBalancedLines', () => {
    it('passes when total debit equals total credit', () => {
      const res = assertBalancedLines([
        { debit: '100000.00' },
        { debit: '15000.00' },
        { credit: '115000.00' },
      ]);
      expect(res.totalDebit.toFixed(2)).toBe('115000.00');
      expect(res.totalCredit.toFixed(2)).toBe('115000.00');
    });

    it('throws when unbalanced', () => {
      expect(() =>
        assertBalancedLines([{ debit: '100.00' }, { credit: '99.99' }])
      ).toThrow(/غير متزن/);
    });

    it('throws when a single line has both debit and credit', () => {
      expect(() =>
        assertBalancedLines([{ debit: '50', credit: '50' }])
      ).toThrow(/مدين ودائن/);
    });

    it('throws on negative amounts', () => {
      expect(() =>
        assertBalancedLines([{ debit: '-10' }, { credit: '-10' }])
      ).toThrow(/سالبة/);
    });

    it('throws when total is zero', () => {
      expect(() =>
        assertBalancedLines([{ debit: '0' }, { credit: '0' }])
      ).toThrow(/أكبر من صفر/);
    });
  });

  describe('calculateProfitMarginVat (ZATCA 15/115)', () => {
    it('extracts VAT from positive margin only', () => {
      // Selling 115,000, Original Purchase 100,000 => Margin = 15,000
      // VAT = 15,000 * 15 / 115 = 1,956.52
      const res = calculateProfitMarginVat('115000', '100000', '0.15');
      expect(res.marginBase.toFixed(2)).toBe('15000.00');
      expect(res.vatAmount.toFixed(2)).toBe('1956.52');
      expect(res.netRevenue.toFixed(2)).toBe('113043.48');
    });

    it('returns zero VAT when sold at cost or loss', () => {
      const atCost = calculateProfitMarginVat('100000', '100000', '0.15');
      expect(atCost.marginBase.toFixed(2)).toBe('0.00');
      expect(atCost.vatAmount.toFixed(2)).toBe('0.00');
      expect(atCost.netRevenue.toFixed(2)).toBe('100000.00');

      const atLoss = calculateProfitMarginVat('95000', '100000', '0.15');
      expect(atLoss.marginBase.toFixed(2)).toBe('0.00');
      expect(atLoss.vatAmount.toFixed(2)).toBe('0.00');
      expect(atLoss.netRevenue.toFixed(2)).toBe('95000.00');
    });
  });
});
