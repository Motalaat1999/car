'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Play } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface AssetItem {
  id: number;
  assetCode: string;
  nameAr: string;
  category: string;
  purchaseCost: string;
  accumulatedDep: string;
  usefulLifeMonths: number;
  status: string;
}

export default function FixedAssetsPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [assets, setAssets] = useState<AssetItem[]>([]);
  const [assetCode, setAssetCode] = useState('');
  const [nameAr, setNameAr] = useState('');
  const [category, setCategory] = useState<'EQUIPMENT' | 'BUILDING' | 'FURNITURE' | 'SERVICE_CAR' | 'IT'>('EQUIPMENT');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [usefulLifeMonths, setUsefulLifeMonths] = useState('60');

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/fixed-assets'));
    if (res.ok) setAssets(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const addAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/fixed-assets'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        assetCode,
        nameAr,
        category,
        purchaseDate: new Date().toISOString().slice(0, 10),
        purchaseCost: Number(purchaseCost),
        salvageValue: 0,
        usefulLifeMonths: Number(usefulLifeMonths),
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إضافة الأصل');
    toast.success('تم تسجيل الأصل الثابت');
    setAssetCode('');
    setNameAr('');
    setPurchaseCost('');
    load();
  };

  const runDep = async () => {
    const res = await fetch(buildUrl('/api/fixed-assets/depreciate'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ branchId: activeBranchId === 'ALL' ? undefined : activeBranchId }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر تشغيل الإهلاك');
    toast.success(`تم إهلاك ${d.assetsProcessed} أصل بقيمة ${d.totalDepreciation} ر.س`);
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Building2 className="h-6 w-6 text-slate-700" />
            الأصول الثابتة والإهلاك (1201 / 1202)
          </h1>
          <p className="text-sm text-slate-500">حساب الإهلاك الشهري تلقائياً بالقسط الثابت</p>
        </div>
        <Button onClick={runDep}>
          <Play className="h-4 w-4 ml-1" />
          تشغيل الإهلاك الشهري
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">إضافة أصل ثابت</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={addAsset} className="grid grid-cols-1 md:grid-cols-6 gap-3">
            <Input placeholder="الكود (FA-001)" value={assetCode} onChange={(e) => setAssetCode(e.target.value)} required />
            <Input placeholder="اسم الأصل" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required />
            <select className="rounded-md border px-3 text-sm bg-white" value={category} onChange={(e) => setCategory(e.target.value as typeof category)}>
              <option value="EQUIPMENT">معدات</option>
              <option value="BUILDING">مباني</option>
              <option value="FURNITURE">أثاث</option>
              <option value="SERVICE_CAR">سيارة خدمة</option>
              <option value="IT">تقنية</option>
            </select>
            <Input type="number" step="0.01" placeholder="التكلفة" value={purchaseCost} onChange={(e) => setPurchaseCost(e.target.value)} required />
            <Input type="number" placeholder="العمر (أشهر)" value={usefulLifeMonths} onChange={(e) => setUsefulLifeMonths(e.target.value)} required />
            <Button type="submit">إضافة الأصل</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">سجل الأصول الثابتة</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">الكود</th>
                <th className="py-2 text-right">الأصل</th>
                <th className="py-2 text-right">الفئة</th>
                <th className="py-2 text-right">التكلفة</th>
                <th className="py-2 text-right">مجمع الإهلاك</th>
                <th className="py-2 text-right">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {assets.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 font-mono">{a.assetCode}</td>
                  <td className="py-2">{a.nameAr}</td>
                  <td className="py-2">{a.category}</td>
                  <td className="py-2 font-mono">{formatSAR(a.purchaseCost)}</td>
                  <td className="py-2 font-mono">{formatSAR(a.accumulatedDep)}</td>
                  <td className="py-2"><Badge variant="secondary">{a.status}</Badge></td>
                </tr>
              ))}
              {assets.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد أصول ثابتة مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
