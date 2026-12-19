'use client';

import React, { useState } from 'react';
import { CalendarCheck2, Calculator, Plug } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { formatSAR } from '@/lib/utils';

export default function IntegrationsPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [zakatData, setZakatData] = useState<{ year: number; zakatBase: string; zakatDue: string } | null>(null);
  const year = new Date().getFullYear();

  const calcZakat = async () => {
    const res = await fetch(buildUrl(`/api/zakat?year=${year}`));
    const d = await res.json();
    if (res.ok) setZakatData(d);
    else toast.error(d.error || 'تعذر احتساب الزكاة');
  };

  const postYearEnd = async () => {
    const res = await fetch(buildUrl('/api/accounting/year-end'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        year,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إقفال السنة');
    toast.success(`تم إقفال السنة ${year} وترحيل صافي النتيجة: ${d.netIncome}`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Plug className="h-6 w-6 text-indigo-600" />
          التكامل المؤسسي والزكاة والإقفال السنوي
        </h1>
        <p className="text-sm text-slate-500">احتساب وعاء الزكاة (2.5%) وإقفال السنة المالية وربط مفاتيح API والـ Webhooks</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Calculator className="h-4 w-4" /> مخصص الزكاة ({year})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Button onClick={calcZakat}>احتساب وعاء الزكاة</Button>
            {zakatData ? (
              <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
                <div className="flex justify-between"><span>الوعاء الزكوي:</span><span className="font-mono font-bold">{formatSAR(zakatData.zakatBase)}</span></div>
                <div className="flex justify-between"><span>الزكاة المستحقة (2.5%):</span><span className="font-mono font-bold text-emerald-700">{formatSAR(zakatData.zakatDue)}</span></div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><CalendarCheck2 className="h-4 w-4" /> إقفال السنة المالية ({year})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-slate-500">
              يُصفّر حسابات الإيرادات (`4xxx`) والمصروفات (`5xxx`) ويرحّل الصافي إلى الأرباح المبقاة (`3102`) ويغلق جميع فترات السنة.
            </p>
            <Button variant="destructive" onClick={postYearEnd}>تنفيذ قيد الإقفال السنوي</Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
