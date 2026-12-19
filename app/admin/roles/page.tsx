'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface RoleItem {
  id: number;
  name: string;
  permissionsJson: string;
}

export default function RolesPage() {
  const [roles, setRoles] = useState<RoleItem[]>([]);

  const load = useCallback(async () => {
    const res = await fetch('/api/roles');
    if (res.ok) setRoles(await res.json());
  }, []);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, 0);
    return () => clearTimeout(id);
  }, [load]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ShieldCheck className="h-6 w-6 text-emerald-600" />
          الأدوار والصلاحيات المرنة (Custom Roles)
        </h1>
        <p className="text-sm text-slate-500">تعريف مصفوفات صلاحيات دقيقة إضافية للأدوار الأربعة الأساسية</p>
      </div>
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
            <CardContent className="py-8 text-center text-slate-400 text-sm">
              لا توجد أدوار مخصصة بعد. يمكنك إنشاؤها عبر <code>POST /api/roles</code>.
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
