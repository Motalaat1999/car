import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';

const previewSchema = z.object({
  vehicleId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive().optional().nullable(),
  customerTaxId: z.string().trim().optional().nullable(),
  salePrice: z.union([z.number(), z.string()]).optional().default(0),
  vatScheme: z.enum(['STANDARD', 'PROFIT_MARGIN', 'ZERO', 'EXEMPT']).optional().default('STANDARD'),
  vatRate: z.union([z.number(), z.string()]).optional().default('0.15'),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'CREDIT', 'FINANCING']).optional().default('CASH'),
  tradeInAppraisalId: z.coerce.number().int().positive().optional().nullable(),
  addOns: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        price: z.coerce.number().min(0).optional(),
      })
    )
    .optional(),
});
import { assertBranchAccess, handleApiError, resolveBranchScope } from '@/lib/auth';
import {
  computeSaleAccounting,
  previewJournalLinesWithNames,
} from '@/lib/accounting/AccountingService';
import { Acc } from '@/lib/accounting/constants';
import { roundMoney, toDec } from '@/lib/money';
import { type JournalLineInput } from '@/lib/accounting/AccountingService';

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const body = previewSchema.parse(await request.json());

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: body.vehicleId },
    });
    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }
    const roleAtBranch = assertBranchAccess(scope, vehicle.branchId);

    const customer = body.customerId
      ? await prisma.customer.findUnique({
          where: { id: body.customerId },
          select: { id: true, taxId: true, customerType: true },
        })
      : body.customerTaxId
      ? { id: 0, taxId: String(body.customerTaxId), customerType: 'COMPANY' }
      : null;

    const activeDeposit = await prisma.deposit.findFirst({
      where: {
        vehicleId: vehicle.id,
        branchId: vehicle.branchId,
        status: 'ACTIVE',
      },
      select: { id: true, amount: true },
    });

    const calc = computeSaleAccounting({
      vehicle,
      customer,
      salePrice: body.salePrice || 0,
      vatScheme: body.vatScheme || 'STANDARD',
      vatRate: body.vatRate ?? '0.15',
      paymentMethod: body.paymentMethod || 'CASH',
      cashAccountCode: body.paymentMethod === 'BANK_TRANSFER' ? Acc.Bank : Acc.Cash,
      activeDepositAmount: activeDeposit?.amount ?? 0,
    });

    let addOnsSubtotal = toDec(0);
    let addOnsVat = toDec(0);
    const extraLines: JournalLineInput[] = [];
    if (Array.isArray(body.addOns) && body.addOns.length > 0) {
      const productIds = body.addOns
        .map((a: { productId?: number }) => Number(a.productId))
        .filter((id: number) => Number.isInteger(id) && id > 0);
      const products = await prisma.addOnProduct.findMany({
        where: { id: { in: productIds }, isActive: true },
      });
      const productMap = new Map(products.map((p) => [p.id, p]));
      for (const item of body.addOns as Array<{ productId: number; price?: number }>) {
        const prod = productMap.get(Number(item.productId));
        if (!prod) continue;
        const price = roundMoney(item.price !== undefined ? item.price : prod.defaultPrice);
        const vatAmt = roundMoney(price.times(prod.vatRate));
        addOnsSubtotal = addOnsSubtotal.plus(price);
        addOnsVat = addOnsVat.plus(vatAmt);
        extraLines.push({
          accountCode: prod.accountCode || Acc.AddOnAndFiRevenue,
          credit: price,
          description: `إضافة/تمويل: ${prod.nameAr}`,
        });
        if (vatAmt.gt(0)) {
          extraLines.push({
            accountCode: Acc.VATOutput,
            credit: vatAmt,
            description: `ضريبة إضافة: ${prod.nameAr}`,
          });
        }
      }
    }

    let tradeInValue = toDec(0);
    if (body.tradeInAppraisalId) {
      const appraisal = await prisma.tradeInAppraisal.findFirst({
        where: {
          id: Number(body.tradeInAppraisalId),
          branchId: vehicle.branchId,
          status: 'APPROVED',
        },
      });
      if (appraisal) {
        tradeInValue = roundMoney(appraisal.approvedValue ?? appraisal.estimatedValue);
        extraLines.push({
          accountCode: Acc.UsedInventory,
          debit: tradeInValue,
          description: `سيارة استبدال ${appraisal.make} ${appraisal.model} (${appraisal.vin})`,
        });
      }
    }

    const addOnsTotal = roundMoney(addOnsSubtotal.plus(addOnsVat));
    const combinedSubtotal = roundMoney(calc.subtotal.plus(addOnsSubtotal));
    const combinedVat = roundMoney(calc.vatAmount.plus(addOnsVat));
    const combinedTotal = roundMoney(calc.totalAmount.plus(addOnsTotal));
    const netCashAdjustment = roundMoney(addOnsTotal.minus(tradeInValue));

    const adjustedLines: JournalLineInput[] = calc.lines.map((line) => ({ ...line }));
    if (!netCashAdjustment.eq(0)) {
      const targetDebitAccount =
        body.paymentMethod === 'FINANCING'
          ? Acc.FinanceReceivable
          : body.paymentMethod === 'CREDIT'
          ? Acc.AR
          : body.paymentMethod === 'BANK_TRANSFER'
          ? Acc.Bank
          : Acc.Cash;
      const receivableIdx = adjustedLines.findIndex(
        (l) => l.accountCode === targetDebitAccount && l.debit && toDec(l.debit).gt(0)
      );
      if (receivableIdx >= 0) {
        const nextAmt = roundMoney(toDec(adjustedLines[receivableIdx].debit!).plus(netCashAdjustment));
        if (nextAmt.gt(0)) {
          adjustedLines[receivableIdx].debit = nextAmt;
        } else {
          adjustedLines.splice(receivableIdx, 1);
        }
      } else if (netCashAdjustment.gt(0)) {
        adjustedLines.unshift({
          accountCode: targetDebitAccount,
          debit: netCashAdjustment,
          description: 'تحصيل صافي الإضافات والتمويل',
        });
      }
    }
    adjustedLines.push(...extraLines);

    const preview = await previewJournalLinesWithNames(adjustedLines);

    // Strip cost/COGS lines if SALES_REP
    const visibleLines =
      roleAtBranch === 'SALES_REP'
        ? preview.lines.filter(
            (l) =>
              l.accountCode !== Acc.COGS &&
              l.accountCode !== Acc.NewInventory &&
              l.accountCode !== Acc.UsedInventory
          )
        : preview.lines;

    const netPayableAfterDeposit = roundMoney(
      combinedTotal.minus(calc.depositApplied).minus(tradeInValue)
    );

    return NextResponse.json({
      subtotal: combinedSubtotal.toFixed(2),
      vatRate: calc.vatRate.toFixed(2),
      vatAmount: combinedVat.toFixed(2),
      totalAmount: combinedTotal.toFixed(2),
      depositApplied: calc.depositApplied.toFixed(2),
      tradeInApplied: tradeInValue.toFixed(2),
      addOnsTotal: addOnsTotal.toFixed(2),
      netPayableAfterDeposit: (netPayableAfterDeposit.gt(0) ? netPayableAfterDeposit : toDec(0)).toFixed(2),
      zatcaSubType: calc.zatcaSubType,
      ...(roleAtBranch !== 'SALES_REP'
        ? {
            marginBase: calc.marginBase?.toFixed(2) ?? null,
            costSnapshot: calc.costSnapshot.toFixed(2),
            netProfit: calc.netProfit.toFixed(2),
          }
        : {}),
      journalPreview: {
        lines: visibleLines,
        totalDebit: preview.totalDebit,
        totalCredit: preview.totalCredit,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
