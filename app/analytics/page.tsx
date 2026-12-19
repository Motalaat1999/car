'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface IntelReport {
  totalAvailable: number;
  averageDaysInStock: number;
  buckets: Record<'0-30' | '31-60' | '61-90' | '90+', number>;
  items: Array<{
    vehicleId: number;
    branchName: string;
    vin: string;
    make: string;
    model: string;
    year: number;
    daysInStock: number;
    bucket: string;
    suggestionReason?: string;
  }>;
}

export default function AnalyticsPage() {
  const { buildUrl } = useErp();
  const [report, setReport] = useState<IntelReport | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/analytics/inventory'));
    if (res.ok) setReport(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-indigo-600" />
          ذكاء المخزون الراكد واقتراحات التحويل
        </h1>
        <p className="text-sm text-slate-500">تحليل أعمار المخزون واقتراح نقل السيارات الأبطأ بيعاً بين الفروع</p>
      </div>

      {report ? (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Card><CardContent className="p-4"><div className="text-xs text-slate-500">المتاح</div><div className="text-2xl font-bold font-mono">{report.totalAvailable}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-slate-500">متوسط العمر (يوم)</div><div className="text-2xl font-bold font-mono">{report.averageDaysInStock}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-slate-500">0–30 يوم</div><div className="text-2xl font-bold font-mono text-emerald-600">{report.buckets['0-30']}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-slate-500">31–60 يوم</div><div className="text-2xl font-bold font-mono text-amber-600">{report.buckets['31-60']}</div></CardContent></Card>
            <Card><CardContent className="p-4"><div className="text-xs text-slate-500">90+ يوم</div><div className="text-2xl font-bold font-mono text-rose-600">{report.buckets['90+']}</div></CardContent></Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">تفاصيل أعمار السيارات</CardTitle></CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-slate-500">
                    <th className="py-2 text-right">السيارة</th>
                    <th className="py-2 text-right">الفرع</th>
                    <th className="py-2 text-right">VIN</th>
                    <th className="py-2 text-right">الأيام</th>
                    <th className="py-2 text-right">الفئة</th>
                    <th className="py-2 text-right">التوصية</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {report.items.map((i) => (
                    <tr key={i.vehicleId}>
                      <td className="py-2">{i.make} {i.model} {i.year}</td>
                      <td className="py-2">{i.branchName}</td>
                      <td className="py-2 font-mono text-xs">{i.vin}</td>
                      <td className="py-2 font-mono">{i.daysInStock}</td>
                      <td className="py-2"><Badge variant="secondary">{i.bucket}</Badge></td>
                      <td className="py-2 text-xs text-indigo-700">{i.suggestionReason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      ) : (
        <Card><CardContent className="py-10 text-center text-slate-400">جاري تحليل المخزون...</CardContent></Card>
      )}
    </div>
  );
}
