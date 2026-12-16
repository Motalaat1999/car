'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, Plus, Shield, UserPlus } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input, Label } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateAr } from '@/lib/utils';

export default function BranchesAndRbacPage() {
  const { auth, buildUrl, refreshAuth } = useErp();
  const [branches, setBranches] = useState<
    Array<{
      id: number;
      code: string;
      nameAr: string;
      city: string;
      crNumber: string | null;
      isMain: boolean;
      isActive: boolean;
      _count: { vehicles: number; invoices: number; userAccesses: number };
    }>
  >([]);
  const [users, setUsers] = useState<
    Array<{
      id: number;
      name: string;
      email: string;
      isActive: boolean;
      branchAccesses: Array<{ role: string; branch: { id: number; nameAr: string } }>;
    }>
  >([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{
      id: number;
      action: string;
      entity: string;
      entityId: string;
      createdAt: string;
      user?: { name: string } | null;
      branch?: { nameAr: string } | null;
    }>
  >([]);

  const [branchModal, setBranchModal] = useState(false);
  const [branchForm, setBranchForm] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    city: '',
    crNumber: '',
    address: '',
  });

  const [userModal, setUserModal] = useState(false);
  const [userForm, setUserForm] = useState({
    name: '',
    email: '',
    password: '',
    branchId: '',
    role: 'SALES_REP',
  });

  const loadAll = useCallback(async () => {
    const [bRes, uRes, aRes] = await Promise.all([
      fetch('/api/branches', { cache: 'no-store' }),
      fetch(buildUrl('/api/users'), { cache: 'no-store' }),
      fetch(buildUrl('/api/audit-logs'), { cache: 'no-store' }),
    ]);
    if (bRes.ok) setBranches(await bRes.json());
    if (uRes.ok) setUsers(await uRes.json());
    if (aRes.ok) setAuditLogs(await aRes.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAll();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadAll]);

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/branches', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(branchForm),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل إنشاء الفرع');
      return;
    }
    toast.success('تم إنشاء الفرع وتهيئة الصناديق ووحدة ZATCA بنجاح');
    setBranchModal(false);
    setBranchForm({ code: '', nameAr: '', nameEn: '', city: '', crNumber: '', address: '' });
    await refreshAuth();
    loadAll();
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/users', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: userForm.name,
        email: userForm.email,
        password: userForm.password,
        accesses: [{ branchId: parseInt(userForm.branchId, 10), role: userForm.role }],
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || 'فشل إنشاء المستخدم');
      return;
    }
    toast.success('تم إنشاء المستخدم وتعيين صلاحية الفرع بنجاح');
    setUserModal(false);
    setUserForm({ name: '', email: '', password: '', branchId: '', role: 'SALES_REP' });
    loadAll();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">إدارة الفروع والصلاحيات (RBAC)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إنشاء الفروع، تعيين الأدوار والوصول المعزول، ومراجعة سجل التدقيق
          </p>
        </div>
        {auth?.isSuperAdmin && (
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setUserModal(true)}>
              <UserPlus className="h-4 w-4" />
              مستخدم جديد
            </Button>
            <Button onClick={() => setBranchModal(true)}>
              <Plus className="h-4 w-4" />
              فرع جديد
            </Button>
          </div>
        )}
      </div>

      <Tabs defaultValue="branches">
        <TabsList>
          <TabsTrigger value="branches">الفروع ({branches.length})</TabsTrigger>
          <TabsTrigger value="users">المستخدمون والصلاحيات ({users.length})</TabsTrigger>
          <TabsTrigger value="audit">سجل التدقيق (Audit Log)</TabsTrigger>
        </TabsList>

        <TabsContent value="branches">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {branches.map((b) => (
              <Card key={b.id}>
                <CardHeader className="pb-2 flex-row items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="h-4 w-4" />
                    {b.nameAr}
                  </CardTitle>
                  <div className="flex gap-1.5">
                    {b.isMain && <Badge variant="default">الفرع الرئيسي</Badge>}
                    <Badge variant={b.isActive ? 'available' : 'danger'}>
                      {b.isActive ? 'نشط' : 'موقوف'}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="text-xs text-slate-600 space-y-1">
                  <div>
                    الكود: <strong className="font-mono">{b.code}</strong> • المدينة: {b.city}
                  </div>
                  <div className="tabular-nums">
                    السيارات: {b._count.vehicles} • الفواتير: {b._count.invoices} • المستخدمون:{' '}
                    {b._count.userAccesses}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>

        <TabsContent value="users">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>الاسم</TableHead>
                    <TableHead>البريد الإلكتروني</TableHead>
                    <TableHead>الفروع والصلاحيات</TableHead>
                    <TableHead>الحالة</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users.map((u) => (
                    <TableRow key={u.id}>
                      <TableCell className="font-semibold">{u.name}</TableCell>
                      <TableCell dir="ltr" className="font-mono text-xs text-end">
                        {u.email}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-1.5">
                          {u.branchAccesses.map((a, idx) => (
                            <Badge key={idx} variant="secondary">
                              <Shield className="h-3 w-3" />
                              {a.branch.nameAr}: {a.role}
                            </Badge>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.isActive ? 'available' : 'danger'}>
                          {u.isActive ? 'مفعل' : 'موقوف'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>التاريخ</TableHead>
                    <TableHead>المستخدم</TableHead>
                    <TableHead>الفرع</TableHead>
                    <TableHead>الإجراء</TableHead>
                    <TableHead>الكيان</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditLogs.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="tabular-nums text-xs">
                        {formatDateAr(l.createdAt)}
                      </TableCell>
                      <TableCell>{l.user?.name || 'النظام'}</TableCell>
                      <TableCell>{l.branch?.nameAr || '—'}</TableCell>
                      <TableCell className="font-mono text-xs">{l.action}</TableCell>
                      <TableCell className="text-xs">
                        {l.entity} #{l.entityId}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* New Branch Modal */}
      <Dialog open={branchModal} onOpenChange={setBranchModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة فرع جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateBranch} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>كود الفرع *</Label>
                <Input
                  required
                  dir="ltr"
                  placeholder="DMM-03"
                  value={branchForm.code}
                  onChange={(e) => setBranchForm((f) => ({ ...f, code: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>المدينة *</Label>
                <Input
                  required
                  placeholder="الدمام"
                  value={branchForm.city}
                  onChange={(e) => setBranchForm((f) => ({ ...f, city: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>اسم الفرع بالعربية *</Label>
              <Input
                required
                value={branchForm.nameAr}
                onChange={(e) => setBranchForm((f) => ({ ...f, nameAr: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>السجل التجاري</Label>
              <Input
                dir="ltr"
                value={branchForm.crNumber}
                onChange={(e) => setBranchForm((f) => ({ ...f, crNumber: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setBranchModal(false)}>
                إلغاء
              </Button>
              <Button type="submit">إنشاء الفرع</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* New User Modal */}
      <Dialog open={userModal} onOpenChange={setUserModal}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة مستخدم وصلاحية فرع</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateUser} className="space-y-3">
            <div className="space-y-1">
              <Label>الاسم الكامل *</Label>
              <Input
                required
                value={userForm.name}
                onChange={(e) => setUserForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>البريد الإلكتروني *</Label>
                <Input
                  required
                  type="email"
                  dir="ltr"
                  value={userForm.email}
                  onChange={(e) => setUserForm((f) => ({ ...f, email: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>كلمة المرور *</Label>
                <Input
                  required
                  type="password"
                  dir="ltr"
                  value={userForm.password}
                  onChange={(e) => setUserForm((f) => ({ ...f, password: e.target.value }))}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>الفرع المصرح *</Label>
                <Select
                  value={userForm.branchId}
                  onValueChange={(v) => setUserForm((f) => ({ ...f, branchId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="اختر الفرع" />
                  </SelectTrigger>
                  <SelectContent>
                    {branches.map((b) => (
                      <SelectItem key={b.id} value={String(b.id)}>
                        {b.nameAr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>الدور (Role) *</Label>
                <Select
                  value={userForm.role}
                  onValueChange={(v) => setUserForm((f) => ({ ...f, role: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUPER_ADMIN">SUPER_ADMIN</SelectItem>
                    <SelectItem value="BRANCH_MANAGER">BRANCH_MANAGER</SelectItem>
                    <SelectItem value="ACCOUNTANT">ACCOUNTANT</SelectItem>
                    <SelectItem value="SALES_REP">SALES_REP</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setUserModal(false)}>
                إلغاء
              </Button>
              <Button type="submit" disabled={!userForm.branchId}>
                حفظ المستخدم
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
