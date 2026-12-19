'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarCheck2, Calculator, Download, Key, Plug, Webhook } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

export default function IntegrationsPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [zakatData, setZakatData] = useState<{ year: number; zakatBase: string; zakatDue: string } | null>(null);
  const [apiKeys, setApiKeys] = useState<Array<{ id: number; name: string; prefix: string; isActive: boolean }>>([]);
  const [webhooks, setWebhooks] = useState<Array<{ id: number; name: string; targetUrl: string; isActive: boolean }>>([]);
  const [newKeyName, setNewKeyName] = useState('');
  const [lastRawKey, setLastRawKey] = useState('');
  const [whName, setWhName] = useState('');
  const [whUrl, setWhUrl] = useState('');
  const year = new Date().getFullYear();

  const loadMeta = useCallback(async () => {
    const [kRes, wRes] = await Promise.all([
      fetch('/api/api-keys'),
      fetch('/api/webhooks/subscriptions'),
    ]);
    if (kRes.ok) setApiKeys(await kRes.json());
    if (wRes.ok) setWebhooks(await wRes.json());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => { void loadMeta(); }, 0);
    return () => clearTimeout(id);
  }, [loadMeta]);

  const calcZakat = async () => {
    const res = await fetch(buildUrl(`/api/zakat?year=${year}`));
    const d = await res.json();
    if (res.ok) setZakatData(d);
    else toast.error(d.error || 'تعذر احتساب الزكاة');
  };

  const postYearEnd = async () => {
    const res = await fetch(buildUrl('/api/accounting/year-end'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        year,
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إقفال السنة');
    toast.success(`تم إقفال السنة ${year} وترحيل صافي النتيجة: ${d.netIncome}`);
  };

  const createApiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/api-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newKeyName, scopes: ['vehicles:read', 'showroom:read'] }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر توليد المفتاح');
    setLastRawKey(d.apiKey);
    setNewKeyName('');
    toast.success('تم إنشاء مفتاح API — احفظه الآن');
    loadMeta();
  };

  const createWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/webhooks/subscriptions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: whName,
        targetUrl: whUrl,
        events: ['vehicle.sold', 'invoice.cleared'],
      }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر إضافة الاشتراك');
    setWhName('');
    setWhUrl('');
    toast.success('تم تسجيل اشتراك Webhook');
    loadMeta();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Plug className="h-6 w-6 text-indigo-600" />
          التكامل المؤسسي والتصدير والزكاة والإقفال
        </h1>
        <p className="text-sm text-slate-500">تصدير Excel (RTL)، مفاتيح API، Webhooks، الزكاة (2.5%)، والإقفال السنوي</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base flex items-center gap-2"><Download className="h-4 w-4" /> تصدير Excel عربي (RTL)</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <a href={buildUrl('/api/export/excel?type=vehicles')} className="inline-flex items-center rounded-md border px-3 py-2 text-sm hover:bg-slate-50">تصدير السيارات</a>
          <a href={buildUrl('/api/export/excel?type=invoices')} className="inline-flex items-center rounded-md border px-3 py-2 text-sm hover:bg-slate-50">تصدير الفواتير</a>
          <a href={buildUrl('/api/export/excel?type=journal')} className="inline-flex items-center rounded-md border px-3 py-2 text-sm hover:bg-slate-50">تصدير القيود اليومية</a>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Calculator className="h-4 w-4" /> مخصص الزكاة ({year})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Button onClick={calcZakat}>احتساب وعاء الزكاة</Button>
            {zakatData ? (
              <div className="rounded-lg bg-slate-50 p-3 text-sm space-y-1">
                <div className="flex justify-between"><span>الوعاء الزكوي:</span><span className="font-mono font-bold">{formatSAR(zakatData.zakatBase)}</span></div>
                <div className="flex justify-between"><span>الزكاة المستحقة (2.5%):</span><span className="font-mono font-bold text-emerald-700">{formatSAR(zakatData.zakatDue)}</span></div>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><CalendarCheck2 className="h-4 w-4" /> إقفال السنة المالية ({year})</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-xs text-slate-500">تصفير الإيرادات (4xxx) والمصروفات (5xxx) إلى الأرباح المبقاة (3102) وإغلاق فترات السنة.</p>
            <Button variant="destructive" onClick={postYearEnd}>تنفيذ قيد الإقفال السنوي</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Key className="h-4 w-4" /> مفاتيح API</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={createApiKey} className="flex gap-2">
              <Input placeholder="اسم المفتاح (مثال: Power BI)" value={newKeyName} onChange={(e) => setNewKeyName(e.target.value)} required />
              <Button type="submit">توليد</Button>
            </form>
            {lastRawKey ? (
              <div className="rounded bg-amber-50 border border-amber-200 p-2 text-xs font-mono break-all">{lastRawKey}</div>
            ) : null}
            <div className="space-y-1 text-sm">
              {apiKeys.map((k) => (
                <div key={k.id} className="flex justify-between border-b py-1">
                  <span>{k.name}</span>
                  <span className="font-mono text-xs text-slate-500">{k.prefix}...</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-base flex items-center gap-2"><Webhook className="h-4 w-4" /> اشتراكات Webhooks</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={createWebhook} className="space-y-2">
              <Input placeholder="الاسم (مثال: منصة حراج)" value={whName} onChange={(e) => setWhName(e.target.value)} required />
              <div className="flex gap-2">
                <Input placeholder="https://example.com/webhook" value={whUrl} onChange={(e) => setWhUrl(e.target.value)} required />
                <Button type="submit">إضافة</Button>
              </div>
            </form>
            <div className="space-y-1 text-sm">
              {webhooks.map((w) => (
                <div key={w.id} className="flex justify-between items-center border-b py-1">
                  <span className="truncate">{w.name}</span>
                  <Badge variant={w.isActive ? 'default' : 'secondary'}>{w.isActive ? 'نشط' : 'موقوف'}</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
