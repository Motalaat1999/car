'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface VoucherItem {
  id: number;
  voucherNumber: string;
  type: 'RECEIPT' | 'PAYMENT';
  partyType: string;
  contraAccount: string;
  amount: string;
  description: string;
  voucherDate: string;
}

export default function VouchersPage() {
  const { buildUrl } = useErp();
  const [items, setItems] = useState<VoucherItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/vouchers'));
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
          <FileSpreadsheet className="h-6 w-6 text-emerald-600" />
          سندات القبض والصرف
        </h1>
        <p className="text-sm text-slate-500">سجل السندات المرحّلة قيودها يومياً مع جاهزية الطباعة A4</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">السندات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">رقم السند</th>
                <th className="py-2 text-right">النوع</th>
                <th className="py-2 text-right">الحساب المقابل</th>
                <th className="py-2 text-right">البيان</th>
                <th className="py-2 text-right">المبلغ</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((v) => (
                <tr key={v.id}>
                  <td className="py-2 font-mono">{v.voucherNumber}</td>
                  <td className="py-2">
                    <Badge variant={v.type === 'RECEIPT' ? 'default' : 'secondary'}>
                      {v.type === 'RECEIPT' ? 'قبض' : 'صرف'}
                    </Badge>
                  </td>
                  <td className="py-2 font-mono">{v.contraAccount}</td>
                  <td className="py-2">{v.description}</td>
                  <td className="py-2 font-mono font-semibold">{formatSAR(v.amount)}</td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">لا توجد سندات مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
