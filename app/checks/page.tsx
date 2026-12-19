'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, Check, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface CheckItem {
  id: number;
  direction: string;
  checkNumber: string;
  bankName: string;
  dueDate: string;
  amount: string;
  status: string;
}

export default function ChecksPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [checks, setChecks] = useState<CheckItem[]>([]);
  const [direction, setDirection] = useState<'RECEIVABLE' | 'PAYABLE'>('RECEIVABLE');
  const [checkNumber, setCheckNumber] = useState('');
  const [bankName, setBankName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [amount, setAmount] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/checks'));
    if (res.ok) setChecks(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const addCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/checks'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        direction,
        checkNumber,
        bankName,
        dueDate,
        amount: Number(amount),
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر تسجيل الشيك');
    toast.success('تم تسجيل الشيك المؤجل');
    setCheckNumber('');
    setBankName('');
    setDueDate('');
    setAmount('');
    load();
  };

  const act = async (id: number, action: 'CLEAR' | 'BOUNCE') => {
    const res = await fetch(`/api/checks/${id}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      const d = await res.json();
      return toast.error(d.error || 'تعذر تنفيذ العملية');
    }
    toast.success(action === 'CLEAR' ? 'تم تحصيل/صرف الشيك' : 'تم تسجيل ارتداد الشيك');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Banknote className="h-6 w-6 text-emerald-600" />
          الشيكات المؤجلة (1110 / 2107)
        </h1>
        <p className="text-sm text-slate-500">شيكات تحت التحصيل وشيكات مؤجلة تحت الدفع</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">تسجيل شيك مؤجل</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={addCheck} className="grid grid-cols-1 md:grid-cols-6 gap-3">
            <select className="rounded-md border px-3 text-sm bg-white" value={direction} onChange={(e) => setDirection(e.target.value as 'RECEIVABLE' | 'PAYABLE')}>
              <option value="RECEIVABLE">وارد (عميل)</option>
              <option value="PAYABLE">صادر (مورد)</option>
            </select>
            <Input placeholder="رقم الشيك" value={checkNumber} onChange={(e) => setCheckNumber(e.target.value)} required />
            <Input placeholder="اسم البنك" value={bankName} onChange={(e) => setBankName(e.target.value)} required />
            <Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="المبلغ" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Button type="submit">حفظ الشيك</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">الشيكات</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">رقم الشيك</th>
                <th className="py-2 text-right">النوع</th>
                <th className="py-2 text-right">البنك</th>
                <th className="py-2 text-right">الاستحقاق</th>
                <th className="py-2 text-right">المبلغ</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {checks.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 font-mono">{c.checkNumber}</td>
                  <td className="py-2">{c.direction === 'RECEIVABLE' ? 'واردة' : 'صادرة'}</td>
                  <td className="py-2">{c.bankName}</td>
                  <td className="py-2 font-mono">{c.dueDate.slice(0, 10)}</td>
                  <td className="py-2 font-mono">{formatSAR(c.amount)}</td>
                  <td className="py-2"><Badge variant="secondary">{c.status}</Badge></td>
                  <td className="py-2 flex gap-1">
                    {c.status === 'PENDING' ? (
                      <>
                        <Button size="sm" variant="outline" onClick={() => act(c.id, 'CLEAR')}>
                          <Check className="h-3.5 w-3.5 ml-1" /> تحصيل
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => act(c.id, 'BOUNCE')}>
                          <RotateCcw className="h-3.5 w-3.5 ml-1" /> ارتداد
                        </Button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              {checks.length === 0 ? (
                <tr><td colSpan={7} className="py-8 text-center text-slate-400">لا توجد شيكات مؤجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
