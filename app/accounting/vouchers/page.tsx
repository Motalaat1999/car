'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { FileSpreadsheet, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { PrintA4Template } from '@/components/print/DocumentPrintTemplates';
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
  branch?: { nameAr: string };
}

export default function VouchersPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [items, setItems] = useState<VoucherItem[]>([]);
  const [type, setType] = useState<'RECEIPT' | 'PAYMENT'>('RECEIPT');
  const [cashAccountId, setCashAccountId] = useState('1');
  const [contraAccount, setContraAccount] = useState('1103');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [selectedPrint, setSelectedPrint] = useState<VoucherItem | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/vouchers'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch(buildUrl('/api/vouchers'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        type,
        partyType: 'OTHER',
        cashAccountId: Number(cashAccountId),
        contraAccount,
        amount: Number(amount),
        description,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إنشاء السند');
    toast.success(`تم إنشاء السند ${d.voucher.voucherNumber}`);
    setAmount('');
    setDescription('');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <FileSpreadsheet className="h-6 w-6 text-emerald-600" />
          سندات القبض والصرف
        </h1>
        <p className="text-sm text-slate-500">ترحيل فوري لقيد مزدوج مع طباعة A4 عربية</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">إنشاء سند جديد</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-6 gap-3">
            <select className="rounded-md border px-3 text-sm bg-white" value={type} onChange={(e) => setType(e.target.value as 'RECEIPT' | 'PAYMENT')}>
              <option value="RECEIPT">سند قبض</option>
              <option value="PAYMENT">سند صرف</option>
            </select>
            <Input type="number" placeholder="معرف الصندوق/البنك" value={cashAccountId} onChange={(e) => setCashAccountId(e.target.value)} required />
            <Input placeholder="الحساب المقابل (1103)" value={contraAccount} onChange={(e) => setContraAccount(e.target.value)} required />
            <Input type="number" step="0.01" placeholder="المبلغ (SAR)" value={amount} onChange={(e) => setAmount(e.target.value)} required />
            <Input placeholder="البيان" value={description} onChange={(e) => setDescription(e.target.value)} required />
            <Button type="submit">ترحيل السند</Button>
          </form>
        </CardContent>
      </Card>

      {selectedPrint ? (
        <PrintA4Template
          title={selectedPrint.type === 'RECEIPT' ? 'سند قبض' : 'سند صرف'}
          documentNumber={selectedPrint.voucherNumber}
          branchName={selectedPrint.branch?.nameAr || 'AutoERP'}
          date={selectedPrint.voucherDate.slice(0, 10)}
          partyLabel="الحساب المقابل"
          partyName={selectedPrint.contraAccount}
          rows={[{ label: 'البيان', value: selectedPrint.description }]}
          totalLabel="المبلغ"
          totalValue={formatSAR(selectedPrint.amount)}
        />
      ) : null}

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
                <th className="py-2 text-right">طباعة</th>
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
                  <td className="py-2">
                    <Button size="sm" variant="outline" onClick={() => setSelectedPrint(v)}>
                      <Printer className="h-3.5 w-3.5 ml-1" /> A4
                    </Button>
                  </td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-slate-400">لا توجد سندات مسجلة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
