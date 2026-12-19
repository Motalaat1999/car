'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  const { buildUrl, activeBranchId } = useErp();
  const [items, setItems] = useState<CustodyItem[]>([]);
  const [employeeUserId, setEmployeeUserId] = useState('');
  const [cashAccountId, setCashAccountId] = useState('1');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/custodies'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const issue = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/custodies'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        employeeUserId: Number(employeeUserId),
        cashAccountId: Number(cashAccountId),
        amount: Number(amount),
        notes,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر صرف العهدة');
    toast.success('تم صرف العهدة وترحيل القيد على 1109');
    setEmployeeUserId('');
    setAmount('');
    setNotes('');
    load();
  };

  const closeCustody = async (custody: CustodyItem) => {
    const remaining = Math.max(
      0,
      Number(custody.issuedAmount) - Number(custody.settledAmount) - Number(custody.returnedAmount)
    );
    const res = await fetch('/api/custodies', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ custodyId: custody.id, returnAmount: remaining }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إقفال العهدة');
    toast.success('تم رد المتبقي وإقفال العهدة');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Wallet className="h-6 w-6 text-sky-600" />
          عُهد الموظفين والمصاريف النثرية (1109)
        </h1>
        <p className="text-sm text-slate-500">صرف وتسوية وردّ العُهد النقدية</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">صرف عهدة جديدة</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={issue} className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <Input type="number" placeholder="معرف الموظف" value={employeeUserId} onChange={(e) => setEmployeeUserId(e.target.value)} required />
            <Input type="number" placeholder="معرف الصندوق" value={cashAccountId} onChange={(e) => setCashAccountId(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Input placeholder="ملاحظات" value={notes} onChange={(e) => setNotes(e.target.value)} />
            <Button type="submit">صرف العهدة</Button>
          </form>
        </CardContent>
      </Card>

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
                <th className="py-2 text-right">إجراء</th>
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
                  <td className="py-2">
                    {c.status !== 'CLOSED' ? (
                      <Button size="sm" variant="outline" onClick={() => closeCustody(c)}>رد المتبقي وإقفال</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">لا توجد عُهد مفتوحة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
