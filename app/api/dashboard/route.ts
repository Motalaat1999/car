import Decimal from 'decimal.js';
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, resolveBranchScope } from '@/lib/auth';
import { roundMoney, toDec } from '@/lib/money';

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [
      monthlySalesInvoices,
      availableVehicles,
      pendingBankApprovals,
      stagnantVehicles,
      incomingTransfers,
      rejectedZatcaInvoices,
      branches,
    ] = await Promise.all([
      prisma.invoice.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'] },
          status: { not: 'CREDITED' },
          issueDate: { gte: monthStart, lte: monthEnd },
        },
        select: {
          branchId: true,
          subtotal: true,
          totalAmount: true,
          netProfit: true,
        },
      }),
      prisma.vehicle.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          status: { in: ['AVAILABLE', 'RESERVED', 'MAINTENANCE'] },
        },
        select: {
          id: true,
          branchId: true,
          condition: true,
          ownershipType: true,
          originalPurchasePrice: true,
          capitalizedExpenses: true,
        },
      }),
      prisma.bankApproval.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          status: { in: ['PENDING', 'INVOICED'] },
        },
        select: { approvedAmount: true },
      }),
      prisma.vehicle.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          status: 'AVAILABLE',
          purchaseDate: { lte: sixtyDaysAgo },
        },
        include: { branch: { select: { nameAr: true } } },
        orderBy: { purchaseDate: 'asc' },
        take: 10,
      }),
      prisma.branchTransfer.findMany({
        where: {
          toBranchId: { in: scope.branchFilterIds },
          status: 'IN_TRANSIT',
        },
        include: {
          vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
          fromBranch: { select: { nameAr: true } },
          toBranch: { select: { nameAr: true } },
        },
        orderBy: { dispatchedAt: 'desc' },
        take: 10,
      }),
      prisma.invoice.findMany({
        where: {
          branchId: { in: scope.branchFilterIds },
          zatcaStatus: 'REJECTED',
        },
        include: {
          branch: { select: { nameAr: true } },
          customer: { select: { name: true } },
        },
        orderBy: { issueDate: 'desc' },
        take: 10,
      }),
      prisma.branch.findMany({
        where: { id: { in: scope.branchFilterIds } },
        orderBy: [{ isMain: 'desc' }, { id: 'asc' }],
      }),
    ]);

    let monthlySales = new Decimal(0);
    let monthlyNetProfit = new Decimal(0);
    for (const inv of monthlySalesInvoices) {
      monthlySales = monthlySales.plus(toDec(inv.totalAmount));
      monthlyNetProfit = monthlyNetProfit.plus(toDec(inv.netProfit ?? 0));
    }

    let inventoryValue = new Decimal(0);
    let newCount = 0;
    let usedCount = 0;
    let consignmentCount = 0;

    for (const v of availableVehicles) {
      if (v.ownershipType === 'CONSIGNMENT') {
        consignmentCount += 1;
      } else {
        inventoryValue = inventoryValue
          .plus(toDec(v.originalPurchasePrice))
          .plus(toDec(v.capitalizedExpenses));
        if (v.condition === 'NEW') newCount += 1;
        else usedCount += 1;
      }
    }

    let pendingBankTotal = new Decimal(0);
    for (const ba of pendingBankApprovals) {
      pendingBankTotal = pendingBankTotal.plus(toDec(ba.approvedAmount));
    }

    const branchSalesChart = branches.map((b) => {
      let sales = new Decimal(0);
      let profit = new Decimal(0);
      for (const inv of monthlySalesInvoices) {
        if (inv.branchId === b.id) {
          sales = sales.plus(toDec(inv.totalAmount));
          profit = profit.plus(toDec(inv.netProfit ?? 0));
        }
      }
      return {
        branchId: b.id,
        branchName: b.nameAr,
        sales: roundMoney(sales).toNumber(),
        ...(scope.effectiveRole !== 'SALES_REP'
          ? { profit: roundMoney(profit).toNumber() }
          : {}),
      };
    });

    const isSalesRep = scope.effectiveRole === 'SALES_REP';

    return NextResponse.json({
      role: scope.effectiveRole,
      kpis: {
        monthlySales: roundMoney(monthlySales).toFixed(2),
        monthlySalesCount: monthlySalesInvoices.length,
        ...(isSalesRep
          ? {}
          : {
              monthlyOperatingProfit: roundMoney(monthlyNetProfit).toFixed(2),
              availableInventoryValue: roundMoney(inventoryValue).toFixed(2),
            }),
        availableVehiclesCount: availableVehicles.length,
        pendingBankApprovalsAmount: roundMoney(pendingBankTotal).toFixed(2),
        pendingBankApprovalsCount: pendingBankApprovals.length,
      },
      charts: {
        branchSales: branchSalesChart,
        inventoryDistribution: [
          { name: 'سيارات جديدة', value: newCount, key: 'NEW' },
          { name: 'سيارات مستعملة', value: usedCount, key: 'USED' },
          { name: 'سيارات أمانة', value: consignmentCount, key: 'CONSIGNMENT' },
        ],
      },
      alerts: {
        stagnantVehicles: stagnantVehicles.map((v) => ({
          id: v.id,
          vin: v.vin,
          make: v.make,
          model: v.model,
          year: v.year,
          branchNameAr: v.branch.nameAr,
          daysInStock: Math.floor(
            (now.getTime() - new Date(v.purchaseDate).getTime()) / (1000 * 60 * 60 * 24)
          ),
        })),
        incomingTransfers,
        rejectedZatcaInvoices: rejectedZatcaInvoices.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          branchNameAr: inv.branch.nameAr,
          customerName: inv.customer?.name || 'عميل نقدي',
          totalAmount: roundMoney(inv.totalAmount).toFixed(2),
          zatcaErrors: inv.zatcaErrors,
        })),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
