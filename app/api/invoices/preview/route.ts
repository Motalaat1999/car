import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, resolveBranchScope } from '@/lib/auth';
import {
  computeSaleAccounting,
  previewJournalLinesWithNames,
} from '@/lib/accounting/AccountingService';
import { Acc } from '@/lib/accounting/constants';

export async function POST(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const body = await request.json();

    const vehicle = await prisma.vehicle.findUnique({
      where: { id: parseInt(body.vehicleId, 10) },
    });
    if (!vehicle) {
      return NextResponse.json({ error: 'السيارة غير موجودة.' }, { status: 404 });
    }
    const roleAtBranch = assertBranchAccess(scope, vehicle.branchId);

    const customer = body.customerId
      ? await prisma.customer.findUnique({
          where: { id: parseInt(body.customerId, 10) },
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

    const preview = await previewJournalLinesWithNames(calc.lines);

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

    return NextResponse.json({
      subtotal: calc.subtotal.toFixed(2),
      vatRate: calc.vatRate.toFixed(2),
      vatAmount: calc.vatAmount.toFixed(2),
      totalAmount: calc.totalAmount.toFixed(2),
      depositApplied: calc.depositApplied.toFixed(2),
      netPayableAfterDeposit: calc.netPayableAfterDeposit.toFixed(2),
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
