'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface RoleItem {
  id: number;
  name: string;
  permissionsJson: string;
}

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [name, setName] = useState('');
  const [permissionsText, setPermissionsText] = useState('vehicles:read, reports:read');

  const load = useCallback(async () => {
    const res = await fetch('/api/roles');
    if (res.ok) setRoles(await res.json());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const permissions = permissionsText.split(',').map((s) => s.trim()).filter(Boolean);
    const res = await fetch('/api/roles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, permissions }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر حفظ الدور');
    toast.success('تم حفظ الدور المخصص');
    setName('');
    load();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-emerald-600" />
          الأدوار والصلاحيات المرنة (Custom Roles)
        </h1>
        <p className="text-sm text-slate-500">مربوطة فعلياً بدالة `requirePermission` في الخادم</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">إنشاء / تحديث دور مخصص</CardTitle></CardHeader>
        <CardContent>
          <form onSubmit={submit} className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <Input placeholder="اسم الدور (مثال: Auditor)" value={name} onChange={(e) => setName(e.target.value)} required />
            <Input className="md:col-span-2 font-mono text-xs" placeholder="vehicles:read, reports:read, journal:reverse" value={permissionsText} onChange={(e) => setPermissionsText(e.target.value)} required />
            <Button type="submit">حفظ الدور</Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {roles.map((r) => {
          let perms: string[] = [];
          try { perms = JSON.parse(r.permissionsJson); } catch { /* noop */ }
          return (
            <Card key={r.id}>
              <CardHeader><CardTitle className="text-base">{r.name}</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap gap-1.5">
                {perms.map((p) => <Badge key={p} variant="secondary" className="font-mono text-xs">{p}</Badge>)}
              </CardContent>
            </Card>
          );
        })}
        {roles.length === 0 ? (
          <Card className="md:col-span-2">
            <CardContent className="py-8 text-center text-slate-400 text-sm">لا توجد أدوار مخصصة بعد.</CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
