'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatSAR } from '@/lib/utils';

interface OpEx {
  id: number;
  accountCode: string;
  description: string;
  amount: string;
  vatAmount: string;
  totalAmount: string;
  paymentMethod: string;
  expenseDate: string;
}

export default function OperatingExpensesPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [items, setItems] = useState<OpEx[]>([]);
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [vatAmount, setVatAmount] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER' | 'CREDIT'>('CASH');

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/operating-expenses'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/operating-expenses'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        description,
        amount: Number(amount),
        vatAmount: Number(vatAmount || 0),
        paymentMethod,
      }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || 'تعذر ترحيل المصروف');
      return;
    }
    toast.success('تم تسجيل وترحيل المصروف التشغيلي');
    setDescription('');
    setAmount('');
    setVatAmount('0');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Receipt className="h-6 w-6 text-rose-600" />
          المصروفات التشغيلية والإدارية
        </h1>
        <p className="text-sm text-slate-500">ترحيل تلقائي لقيد مزدوج على حساب 5102 وضريبة المدخلات 1108</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">تسجيل مصروف جديد</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <Input placeholder="بيان المصروف" value={description} onChange={(e) => setDescription(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="المبلغ قبل الضريبة" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="ضريبة المدخلات" value={vatAmount} onChange={(e) => setVatAmount(e.target.value)} />
            <select className="rounded-md border px-3 text-sm bg-white" value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as 'CASH' | 'BANK_TRANSFER' | 'CREDIT')}>
              <option value="CASH">نقداً (1101)</option>
              <option value="BANK_TRANSFER">تحويل بنكي (1102)</option>
              <option value="CREDIT">آجل (2101)</option>
            </select>
            <Button type="submit">ترحيل المصروف</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="pt-4 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">البيان</th>
                <th className="py-2 text-right">الحساب</th>
                <th className="py-2 text-right">المبلغ</th>
                <th className="py-2 text-right">الضريبة</th>
                <th className="py-2 text-right">الإجمالي</th>
                <th className="py-2 text-right">طريقة الدفع</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((x) => (
                <tr key={x.id}>
                  <td className="py-2">{x.description}</td>
                  <td className="py-2 font-mono">{x.accountCode}</td>
                  <td className="py-2 font-mono">{formatSAR(x.amount)}</td>
                  <td className="py-2 font-mono">{formatSAR(x.vatAmount)}</td>
                  <td className="py-2 font-mono font-semibold">{formatSAR(x.totalAmount)}</td>
                  <td className="py-2">{x.paymentMethod}</td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد مصروفات مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
