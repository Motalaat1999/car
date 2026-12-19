'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, Plus, UserCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

const STAGES = [
  { key: 'NEW', label: 'جديد' },
  { key: 'CONTACTED', label: 'تم التواصل' },
  { key: 'TEST_DRIVE', label: 'تجربة قيادة' },
  { key: 'QUOTED', label: 'عرض سعر' },
  { key: 'DEPOSIT', label: 'عربون' },
  { key: 'WON', label: 'تم البيع' },
  { key: 'LOST', label: 'مفقود' },
] as const;

interface LeadItem {
  id: number;
  fullName: string;
  phone: string;
  source: string;
  stage: string;
  budget: string | null;
  nextFollowUpAt: string | null;
  assignedRep?: { name: string } | null;
}

export default function CrmPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [leads, setLeads] = useState<LeadItem[]>([]);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [budget, setBudget] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/leads'));
    if (res.ok) setLeads(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !phone) return;
    setLoading(true);
    const res = await fetch(buildUrl('/api/leads'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        fullName,
        phone,
        budget: budget || undefined,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || 'تعذر حفظ العميل المحتمل');
      return;
    }
    toast.success('تم إضافة العميل المحتمل');
    setFullName('');
    setPhone('');
    setBudget('');
    load();
  };

  const updateStage = async (id: number, stage: string) => {
    const res = await fetch(`/api/leads/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stage }),
    });
    if (res.ok) {
      toast.success('تم تحديث المرحلة');
      load();
    }
  };

  const convertLead = async (id: number) => {
    const res = await fetch(`/api/leads/${id}/convert`, { method: 'POST' });
    if (res.ok) {
      toast.success('تم تحويل العميل المحتمل إلى سجل عميل دائم');
      load();
    }
  };

  const waLink = (p: string, name: string) => {
    const digits = p.replace(/\D/g, '');
    const norm = digits.startsWith('05') ? `966${digits.slice(1)}` : digits;
    return `https://wa.me/${norm}?text=${encodeURIComponent(`مرحباً ${name}، شكراً لتواصلكم مع معرض AutoERP.`)}`;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">إدارة العملاء المحتملين (CRM)</h1>
          <p className="text-sm text-slate-500">لوحة كانبان لمراحل البيع ومتابعة العملاء</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">إضافة عميل محتمل جديد</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Input placeholder="الاسم الكامل" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
            <Input placeholder="رقم الجوال (05xxxxxxxx)" value={phone} onChange={(e) => setPhone(e.target.value)} required />
            <Input type="number" placeholder="الميزانية المتوقعة (SAR)" value={budget} onChange={(e) => setBudget(e.target.value)} />
            <Button type="submit" disabled={loading}>
              <Plus className="h-4 w-4 ml-1" />
              إضافة
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-4 gap-4">
        {STAGES.map((st) => {
          const items = leads.filter((l) => l.stage === st.key);
          return (
            <Card key={st.key} className="bg-slate-50/70">
              <CardHeader className="py-3 px-4 flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-semibold">{st.label}</CardTitle>
                <Badge variant="secondary">{items.length}</Badge>
              </CardHeader>
              <CardContent className="px-3 pb-3 space-y-2">
                {items.map((lead) => (
                  <div key={lead.id} className="rounded-lg border bg-white p-3 space-y-2 shadow-xs">
                    <div className="font-semibold text-sm">{lead.fullName}</div>
                    <div className="text-xs text-slate-500 font-mono">{lead.phone}</div>
                    {lead.budget ? (
                      <div className="text-xs text-emerald-700 font-mono">{formatSAR(lead.budget)}</div>
                    ) : null}
                    <div className="flex flex-wrap gap-1 pt-1">
                      <a
                        href={waLink(lead.phone, lead.fullName)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center rounded border px-2 py-1 text-[11px] text-emerald-700 hover:bg-emerald-50"
                      >
                        <MessageCircle className="h-3 w-3 ml-1" />
                        واتساب
                      </a>
                      <Button size="sm" variant="outline" className="h-6 text-[11px] px-2" onClick={() => convertLead(lead.id)}>
                        <UserCheck className="h-3 w-3 ml-1" />
                        تحويل
                      </Button>
                      <select
                        className="rounded border px-1.5 py-0.5 text-[11px] bg-white"
                        value={lead.stage}
                        onChange={(e) => updateStage(lead.id, e.target.value)}
                      >
                        {STAGES.map((opt) => (
                          <option key={opt.key} value={opt.key}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
                {items.length === 0 ? (
                  <p className="text-xs text-slate-400 text-center py-4">لا توجد سجلات</p>
                ) : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
