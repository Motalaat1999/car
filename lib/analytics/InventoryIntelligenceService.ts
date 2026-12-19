import { prisma } from '@/lib/prisma';

export interface AgingItem {
  vehicleId: number;
  branchId: number;
  branchName: string;
  vin: string;
  make: string;
  model: string;
  year: number;
  daysInStock: number;
  bucket: '0-30' | '31-60' | '61-90' | '90+';
  suggestedTransferToBranchId?: number;
  suggestedTransferToBranchName?: string;
  suggestionReason?: string;
}

export interface InventoryIntelligenceReport {
  totalAvailable: number;
  averageDaysInStock: number;
  buckets: Record<'0-30' | '31-60' | '61-90' | '90+', number>;
  items: AgingItem[];
  transferSuggestions: AgingItem[];
}

export async function analyzeInventoryIntelligence(
  branchFilterIds: number[]
): Promise<InventoryIntelligenceReport> {
  const now = Date.now();
  const [availableVehicles, soldInvoices, branches] = await Promise.all([
    prisma.vehicle.findMany({
      where: { branchId: { in: branchFilterIds }, status: { in: ['AVAILABLE', 'RESERVED'] } },
      select: {
        id: true,
        branchId: true,
        vin: true,
        make: true,
        model: true,
        year: true,
        purchaseDate: true,
        branch: { select: { nameAr: true } },
      },
    }),
    prisma.invoice.findMany({
      where: {
        invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE'] },
        vehicleId: { not: null },
      },
      select: {
        branchId: true,
        issueDate: true,
        vehicle: { select: { make: true, model: true, purchaseDate: true } },
      },
    }),
    prisma.branch.findMany({ where: { isActive: true }, select: { id: true, nameAr: true } }),
  ]);

  const branchNameMap = new Map(branches.map((b) => [b.id, b.nameAr]));

  // Average days to sell per model per branch
  const velocityMap = new Map<string, { sumDays: number; count: number }>();
  for (const inv of soldInvoices) {
    if (!inv.vehicle) continue;
    const days = Math.max(
      1,
      Math.round((inv.issueDate.getTime() - inv.vehicle.purchaseDate.getTime()) / 86_400_000)
    );
    const key = `${inv.branchId}:${inv.vehicle.make.toLowerCase()}:${inv.vehicle.model.toLowerCase()}`;
    const prev = velocityMap.get(key) ?? { sumDays: 0, count: 0 };
    velocityMap.set(key, { sumDays: prev.sumDays + days, count: prev.count + 1 });
  }

  const buckets: Record<'0-30' | '31-60' | '61-90' | '90+', number> = {
    '0-30': 0,
    '31-60': 0,
    '61-90': 0,
    '90+': 0,
  };

  let sumDays = 0;
  const items: AgingItem[] = [];

  for (const v of availableVehicles) {
    const daysInStock = Math.max(0, Math.floor((now - v.purchaseDate.getTime()) / 86_400_000));
    sumDays += daysInStock;
    const bucket: AgingItem['bucket'] =
      daysInStock <= 30 ? '0-30' : daysInStock <= 60 ? '31-60' : daysInStock <= 90 ? '61-90' : '90+';
    buckets[bucket] += 1;

    const item: AgingItem = {
      vehicleId: v.id,
      branchId: v.branchId,
      branchName: v.branch.nameAr,
      vin: v.vin,
      make: v.make,
      model: v.model,
      year: v.year,
      daysInStock,
      bucket,
    };

    if (daysInStock > 60) {
      const currentKey = `${v.branchId}:${v.make.toLowerCase()}:${v.model.toLowerCase()}`;
      const currentStat = velocityMap.get(currentKey);
      const currentAvg = currentStat ? currentStat.sumDays / currentStat.count : daysInStock;

      let bestBranch: { id: number; avg: number } | null = null;
      for (const b of branches) {
        if (b.id === v.branchId) continue;
        const otherKey = `${b.id}:${v.make.toLowerCase()}:${v.model.toLowerCase()}`;
        const otherStat = velocityMap.get(otherKey);
        if (!otherStat || otherStat.count === 0) continue;
        const otherAvg = otherStat.sumDays / otherStat.count;
        if (otherAvg <= currentAvg * 0.7 && (!bestBranch || otherAvg < bestBranch.avg)) {
          bestBranch = { id: b.id, avg: otherAvg };
        }
      }

      if (bestBranch) {
        item.suggestedTransferToBranchId = bestBranch.id;
        item.suggestedTransferToBranchName = branchNameMap.get(bestBranch.id) ?? `فرع #${bestBranch.id}`;
        item.suggestionReason = `متوسط بيع الموديل في ${item.suggestedTransferToBranchName} (${Math.round(bestBranch.avg)} يوم) أسرع بـ 30%+`;
      }
    }

    items.push(item);
  }

  return {
    totalAvailable: availableVehicles.length,
    averageDaysInStock: availableVehicles.length > 0 ? Math.round(sumDays / availableVehicles.length) : 0,
    buckets,
    items: items.sort((a, b) => b.daysInStock - a.daysInStock),
    transferSuggestions: items.filter((i) => Boolean(i.suggestedTransferToBranchId)),
  };
}
