'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface KeyLog {
  id: number;
  keyType: string;
  holderName: string;
  purpose: string;
  checkedOutAt: string;
  returnedAt: string | null;
  vehicle: { make: string; model: string; year: number; vin: string };
}

export default function KeysPage() {
  const { buildUrl } = useErp();
  const [logs, setLogs] = useState<KeyLog[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/keys'));
    if (res.ok) setLogs(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const markReturned = async (id: number) => {
    const res = await fetch('/api/keys', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      toast.success('تم توثيق استرجاع المفتاح');
      load();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <KeyRound className="h-6 w-6 text-amber-600" />
          تتبع المفاتيح ولوحات التجربة
        </h1>
        <p className="text-sm text-slate-500">سجل استلام وتسليم مفاتيح السيارات وسيارات العرض</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">السجل</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">السيارة</th>
                <th className="py-2 text-right">المفتاح/اللوحة</th>
                <th className="py-2 text-right">المستلم</th>
                <th className="py-2 text-right">الغرض</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {logs.map((l) => (
                <tr key={l.id}>
                  <td className="py-2">{l.vehicle.make} {l.vehicle.model} {l.vehicle.year}</td>
                  <td className="py-2 font-mono text-xs">{l.keyType}</td>
                  <td className="py-2">{l.holderName}</td>
                  <td className="py-2">{l.purpose}</td>
                  <td className="py-2">
                    <Badge variant={l.returnedAt ? 'secondary' : 'default'}>
                      {l.returnedAt ? 'مسترجع' : 'قيد الاستخدام'}
                    </Badge>
                  </td>
                  <td className="py-2">
                    {!l.returnedAt ? (
                      <Button size="sm" variant="outline" onClick={() => markReturned(l.id)}>تسجيل الإرجاع</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {logs.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد حركات مفاتيح مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
