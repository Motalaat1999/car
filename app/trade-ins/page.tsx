'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeftRight, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface TradeInItem {
  id: number;
  vin: string;
  make: string;
  model: string;
  year: number;
  mileage: number;
  estimatedValue: string;
  approvedValue: string | null;
  status: string;
  customer: { name: string };
}

export default function TradeInsPage() {
  const { buildUrl } = useErp();
  const [items, setItems] = useState<TradeInItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/trade-ins'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const act = async (id: number, action: 'APPROVE' | 'REJECT' | 'CONVERT') => {
    const res = await fetch('/api/trade-ins', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || 'تعذر تنفيذ الإجراء');
      return;
    }
    toast.success('تم تحديث حالة طلب الاستبدال');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ArrowLeftRight className="h-6 w-6 text-indigo-600" />
          تقييم واعتماد الاستبدال (Trade-In)
        </h1>
        <p className="text-sm text-slate-500">تحويل سيارات الاستبدال المعتمدة إلى مخزون المستعمل (`1106`)</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">طلبات التقييم</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">العميل</th>
                <th className="py-2 text-right">السيارة</th>
                <th className="py-2 text-right">VIN</th>
                <th className="py-2 text-right">التقييم المبدئي</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="py-2">{item.customer.name}</td>
                  <td className="py-2">{item.make} {item.model} {item.year}</td>
                  <td className="py-2 font-mono text-xs">{item.vin}</td>
                  <td className="py-2 font-mono">{formatSAR(item.estimatedValue)}</td>
                  <td className="py-2"><Badge variant="secondary">{item.status}</Badge></td>
                  <td className="py-2 flex gap-2">
                    {item.status === 'PENDING' ? (
                      <Button size="sm" variant="outline" onClick={() => act(item.id, 'APPROVE')}>اعتماد</Button>
                    ) : null}
                    {item.status === 'APPROVED' ? (
                      <Button size="sm" onClick={() => act(item.id, 'CONVERT')}>
                        <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
                        إدخال للمخزون
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد طلبات استبدال حالياً</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
