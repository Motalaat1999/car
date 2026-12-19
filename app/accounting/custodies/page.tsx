'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface CustodyItem {
  id: number;
  employeeUserId: number;
  issuedAmount: string;
  settledAmount: string;
  returnedAmount: string;
  status: string;
  notes: string | null;
}

export default function CustodiesPage() {
  const { buildUrl } = useErp();
  const [items, setItems] = useState<CustodyItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/custodies'));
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
          <Wallet className="h-6 w-6 text-sky-600" />
          عُهد الموظفين والمصاريف النثرية (`1109`)
        </h1>
        <p className="text-sm text-slate-500">متابعة صرف وتسوية وردّ العُهد النقدية</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">العُهد المسجلة</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">#</th>
                <th className="py-2 text-right">معرف الموظف</th>
                <th className="py-2 text-right">المصروف</th>
                <th className="py-2 text-right">المُسوّى</th>
                <th className="py-2 text-right">المُردود</th>
                <th className="py-2 text-right">الحالة</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 font-mono">#{c.id}</td>
                  <td className="py-2 font-mono">{c.employeeUserId}</td>
                  <td className="py-2 font-mono">{formatSAR(c.issuedAmount)}</td>
                  <td className="py-2 font-mono">{formatSAR(c.settledAmount)}</td>
                  <td className="py-2 font-mono">{formatSAR(c.returnedAmount)}</td>
                  <td className="py-2"><Badge variant="secondary">{c.status}</Badge></td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد عُهد مفتوحة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
