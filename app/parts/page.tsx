'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { formatSAR } from '@/lib/utils';

interface PartItem {
  id: number;
  sku: string;
  nameAr: string;
  quantity: string;
  avgCost: string;
  salePrice: string;
}

export default function PartsPage() {
  const { buildUrl } = useErp();
  const [items, setItems] = useState<PartItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/inventory-items'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="h-6 w-6 text-amber-600" />
          مخزون قطع الغيار والإكسسوارات (`1111`)
        </h1>
        <p className="text-sm text-slate-500">إدارة الأصناف الكمية ومتوسط التكلفة وأسعار البيع</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">الأصناف</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">SKU</th>
                <th className="py-2 text-right">الصنف</th>
                <th className="py-2 text-right">الكمية</th>
                <th className="py-2 text-right">متوسط التكلفة</th>
                <th className="py-2 text-right">سعر البيع</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((p) => (
                <tr key={p.id}>
                  <td className="py-2 font-mono">{p.sku}</td>
                  <td className="py-2">{p.nameAr}</td>
                  <td className="py-2 font-mono">{p.quantity}</td>
                  <td className="py-2 font-mono">{formatSAR(p.avgCost)}</td>
                  <td className="py-2 font-mono">{formatSAR(p.salePrice)}</td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">لا توجد أصناف مخزون</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
