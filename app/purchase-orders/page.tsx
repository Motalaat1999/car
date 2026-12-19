'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ClipboardList } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface PoItem {
  id: number;
  poNumber: string;
  status: string;
  totalAmount: string;
  currency: string;
  exchangeRate: string;
  supplier: { name: string };
}

export default function PurchaseOrdersPage() {
  const { buildUrl } = useErp();
  const [orders, setOrders] = useState<PoItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/purchase-orders'));
    if (res.ok) setOrders(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardList className="h-6 w-6 text-indigo-600" />
          أوامر الشراء (Purchase Orders)
        </h1>
        <p className="text-sm text-slate-500">إدارة طلبات الشراء متعددة العملات قبل الاستلام</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">أوامر الشراء</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">رقم الأمر</th>
                <th className="py-2 text-right">المورد</th>
                <th className="py-2 text-right">الإجمالي</th>
                <th className="py-2 text-right">العملة</th>
                <th className="py-2 text-right">سعر الصرف</th>
                <th className="py-2 text-right">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((po) => (
                <tr key={po.id}>
                  <td className="py-2 font-mono">{po.poNumber}</td>
                  <td className="py-2">{po.supplier.name}</td>
                  <td className="py-2 font-mono">{formatSAR(po.totalAmount)}</td>
                  <td className="py-2 font-mono">{po.currency}</td>
                  <td className="py-2 font-mono">{po.exchangeRate}</td>
                  <td className="py-2"><Badge variant="secondary">{po.status}</Badge></td>
                </tr>
              ))}
              {orders.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد أوامر شراء مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
