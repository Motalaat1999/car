'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Users } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

interface Employee {
  id: number;
  employeeNumber: string;
  fullName: string;
  jobTitle: string;
  basicSalary: string;
  housingAllow: string;
  transportAllow: string;
}

interface PayrollRun {
  id: number;
  year: number;
  month: number;
  status: string;
  totalGross: string;
  totalNet: string;
}

export default function HrPage() {
  const { buildUrl, activeBranchId } = useErp();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [runs, setRuns] = useState<PayrollRun[]>([]);

  const load = useCallback(async () => {
    const [eRes, pRes] = await Promise.all([
      fetch(buildUrl('/api/employees')),
      fetch(buildUrl('/api/payroll')),
    ]);
    if (eRes.ok) setEmployees(await eRes.json());
    if (pRes.ok) setRuns(await pRes.json());
  }, [buildUrl]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const createPayroll = async () => {
    const now = new Date();
    const res = await fetch(buildUrl('/api/payroll'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: activeBranchId === 'ALL' ? undefined : activeBranchId,
        year: now.getFullYear(),
        month: now.getMonth() + 1,
      }),
    });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || 'تعذر إنشاء مسير الرواتب');
      return;
    }
    toast.success('تم إنشاء مسير الرواتب (مسودة)');
    load();
  };

  const postRun = async (id: number) => {
    const res = await fetch(`/api/payroll/${id}/post`, { method: 'POST' });
    const d = await res.json();
    if (!res.ok) {
      toast.error(d.error || 'تعذر ترحيل المسير');
      return;
    }
    toast.success('تم ترحيل قيد الرواتب والعمولات والتأمينات');
    load();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Users className="h-6 w-6 text-blue-600" />
            الموارد البشرية ومسير الرواتب
          </h1>
          <p className="text-sm text-slate-500">إدارة الموظفين والتأمينات (GOSI) ومخصص نهاية الخدمة والعمولات المدمجة</p>
        </div>
        <Button onClick={createPayroll}>إنشاء مسير الشهر الحالي</Button>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">مسيرات الرواتب</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">الفترة</th>
                <th className="py-2 text-right">الإجمالي</th>
                <th className="py-2 text-right">الصافي</th>
                <th className="py-2 text-right">الحالة</th>
                <th className="py-2 text-right">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {runs.map((r) => (
                <tr key={r.id}>
                  <td className="py-2 font-mono">{r.year}/{r.month}</td>
                  <td className="py-2 font-mono">{formatSAR(r.totalGross)}</td>
                  <td className="py-2 font-mono font-semibold">{formatSAR(r.totalNet)}</td>
                  <td className="py-2"><Badge variant="secondary">{r.status}</Badge></td>
                  <td className="py-2">
                    {r.status === 'DRAFT' ? (
                      <Button size="sm" onClick={() => postRun(r.id)}>ترحيل محاسبي</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
              {runs.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-slate-400">لا توجد مسيرات رواتب</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">الموظفون ({employees.length})</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-slate-500">
                <th className="py-2 text-right">الرقم الوظيفي</th>
                <th className="py-2 text-right">الاسم</th>
                <th className="py-2 text-right">المسمى</th>
                <th className="py-2 text-right">الأساسي</th>
                <th className="py-2 text-right">البدلات</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {employees.map((e) => (
                <tr key={e.id}>
                  <td className="py-2 font-mono">{e.employeeNumber}</td>
                  <td className="py-2">{e.fullName}</td>
                  <td className="py-2">{e.jobTitle}</td>
                  <td className="py-2 font-mono">{formatSAR(e.basicSalary)}</td>
                  <td className="py-2 font-mono">{formatSAR(Number(e.housingAllow) + Number(e.transportAllow))}</td>
                </tr>
              ))}
              {employees.length === 0 ? (
                <tr><td colSpan={5} className="py-6 text-center text-slate-400">لا يوجد موظفون مسجلون</td></tr>
              ) : null}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
