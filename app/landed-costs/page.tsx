'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Ship } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface Shipment {
  id: number;
  shipmentNumber: string;
  shippingCost: string;
  insuranceCost: string;
  customsDuty: string;
  clearanceFees: string;
  allocationBasis: string;
  status: string;
}

export default function LandedCostsPage() {
  const { buildUrl } = useErp();
  const [shipments, setShipments] = useState<Shipment[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/landed-costs'));
    if (res.ok) setShipments(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const allocate = async (id: number) => {
    const res = await fetch(`/api/landed-costs/${id}/allocate`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || 'تعذر توزيع التكلفة');
      return;
    }
    toast.success('تم توزيع التكلفة الواصلة على السيارات');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Ship className="h-6 w-6 text-cyan-700" />
          التكلفة الواصلة والاستيراد (`1112`)
        </h1>
        <p className="text-sm text-slate-500">توزيع الشحن والجمارك والتأمين والتخليص على تكلفة السيارات</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">الشحنات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">رقم الشحنة</th>
                <th className="py-2 text-right">الشحن</th>
                <th className="py-2 text-right">الجمارك</th>
                <th className="py-2 text-right">التأمين</th>
                <th className="py-2 text-right">التخليص</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {shipments.map((s) => (
                <tr key={s.id}>
                  <td className="py-2 font-mono">{s.shipmentNumber}</td>
                  <td className="py-2 font-mono">{formatSAR(s.shippingCost)}</td>
                  <td className="py-2 font-mono">{formatSAR(s.customsDuty)}</td>
                  <td className="py-2 font-mono">{formatSAR(s.insuranceCost)}</td>
                  <td className="py-2 font-mono">{formatSAR(s.clearanceFees)}</td>
                  <td className="py-2"><Badge variant="secondary">{s.status}</Badge></td>
                  <td className="py-2">
                    {s.status === 'OPEN' ? (
                      <Button size="sm" onClick={() => allocate(s.id)}>توزيع على السيارات</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {shipments.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">لا توجد شحنات استيراد</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
