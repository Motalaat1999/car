'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';

interface ApprovalItem {
  id: number;
  actionType: string;
  entityType: string;
  entityId: number;
  status: string;
  createdAt: string;
}

export default function ApprovalsPage() {
  const { buildUrl } = useErp();
  const [items, setItems] = useState<ApprovalItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/approvals'));
    if (res.ok) setItems(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const decide = async (id: number, decision: 'APPROVED' | 'REJECTED') => {
    const res = await fetch(`/api/approvals/${id}/decide`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision }),
    });
    if (!res.ok) {
      const d = await res.json();
      toast.error(d.error || 'تعذر تنفيذ القرار');
      return;
    }
    toast.success(decision === 'APPROVED' ? 'تم اعتماد الطلب' : 'تم رفض الطلب');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShieldAlert className="h-6 w-6 text-amber-600" />
          مركز الموافقات والحوكمة
        </h1>
        <p className="text-sm text-slate-500">اعتماد الخصومات العالية، عكس القيود، رد العربون، وأوامر الشراء الكبيرة</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">طلبات الموافقة</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">#</th>
                <th className="py-2 text-right">نوع الإجراء</th>
                <th className="py-2 text-right">الكيان</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">القرار</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((it) => (
                <tr key={it.id}>
                  <td className="py-2 font-mono">#{it.id}</td>
                  <td className="py-2 font-mono">{it.actionType}</td>
                  <td className="py-2">{it.entityType} #{it.entityId}</td>
                  <td className="py-2"><Badge variant="secondary">{it.status}</Badge></td>
                  <td className="py-2 flex gap-2">
                    {it.status === 'PENDING' ? (
                      <>
                        <Button size="sm" onClick={() => decide(it.id, 'APPROVED')}>
                          <CheckCircle2 className="h-3.5 w-3.5 ml-1" /> اعتماد
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => decide(it.id, 'REJECTED')}>
                          <XCircle className="h-3.5 w-3.5 ml-1" /> رفض
                        </Button>
                      </>
                    ) : null}
                  </td>
                </tr>
              ))}
              {items.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-slate-400">لا توجد طلبات موافقة معلقة</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
