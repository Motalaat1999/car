'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  const { buildUrl, activeBranchId } = useErp();
  const [items, setItems] = useState<PartItem[]>([]);
  const [sku, setSku] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [avgCost, setAvgCost] = useState('');
  const [salePrice, setSalePrice] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/inventory-items'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/inventory-items'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        sku,
        nameAr,
        quantity: Number(quantity),
        avgCost: Number(avgCost),
        salePrice: Number(salePrice),
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر حفظ الصنف');
    toast.success('تم حفظ صنف المخزون');
    setSku('');
    setNameAr('');
    setAvgCost('');
    setSalePrice('');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Package className="h-6 w-6 text-amber-600" />
          مخزون قطع الغيار والإكسسوارات (1111)
        </h1>
        <p className="text-sm text-slate-500">إدارة الأصناف الكمية ومتوسط التكلفة وأسعار البيع</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">إضافة / تحديث صنف</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
            <Input placeholder="رمز الصنف SKU" value={sku} onChange={(e) => setSku(e.target.value)} required />
            <Input placeholder="اسم الصنف" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required />
            <Input type="number" step="0.001" placeholder="الكمية" value={quantity} onChange={(e) => setQuantity(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="التكلفة" value={avgCost} onChange={(e) => setAvgCost(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="سعر البيع" value={salePrice} onChange={(e) => setSalePrice(e.target.value)} required />
            <Button type="submit">حفظ</Button>
          </form>
        </CardContent>
      </Card>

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
