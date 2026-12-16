'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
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

export default function PartiesPage() {
  const { isSalesRep } = useErp();
  const [customers, setCustomers] = useState<
    Array<{
      id: number;
      name: string;
      customerType: string;
      taxId: string | null;
      phone: string | null;
      city: string | null;
    }>
  >([]);
  const [suppliers, setSuppliers] = useState<
    Array<{
      id: number;
      name: string;
      taxId: string | null;
      phone: string | null;
      city: string | null;
    }>
  >([]);

  const [openType, setOpenType] = useState<'CUSTOMER' | 'SUPPLIER' | null>(null);
  const [form, setForm] = useState({
    name: '',
    customerType: 'INDIVIDUAL',
    taxId: '',
    phone: '',
    city: 'الرياض',
  });

  const load = useCallback(async () => {
    const [cRes, sRes] = await Promise.all([
      fetch('/api/customers', { cache: 'no-store' }),
      fetch('/api/suppliers', { cache: 'no-store' }),
    ]);
    if (cRes.ok) setCustomers(await cRes.json());
    if (sRes.ok) setSuppliers(await sRes.json());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = openType === 'SUPPLIER' ? '/api/suppliers' : '/api/customers';
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    if (!res.ok) {
      const j = await res.json();
      toast.error(j.error || 'فشل الحفظ');
      return;
    }
    toast.success('تمت إضافة الطرف بنجاح');
    setOpenType(null);
    setForm({ name: '', customerType: 'INDIVIDUAL', taxId: '', phone: '', city: 'الرياض' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">الأطراف (العملاء، البنوك، الموردون)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            إدارة بيانات الأفراد والشركات (B2B) وبنوك التمويل وملاك سيارات الأمانة والموردين
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setOpenType('CUSTOMER')}>
            <Plus className="h-4 w-4" />
            عميل / جهة تمويل
          </Button>
          {!isSalesRep && (
            <Button onClick={() => setOpenType('SUPPLIER')}>
              <Plus className="h-4 w-4" />
              مورد جديد
            </Button>
          )}
        </div>
      </div>

      <Tabs defaultValue="customers">
        <TabsList>
          <TabsTrigger value="customers">العملاء وجهات التمويل ({customers.length})</TabsTrigger>
          <TabsTrigger value="suppliers">الموردون ({suppliers.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="customers">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>الاسم</TableHead>
                    <TableHead>التصنيف</TableHead>
                    <TableHead>الرقم الضريبي</TableHead>
                    <TableHead>الجوال</TableHead>
                    <TableHead>المدينة</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell className="font-semibold">{c.name}</TableCell>
                      <TableCell>
                        <Badge variant="secondary">{c.customerType}</Badge>
                      </TableCell>
                      <TableCell dir="ltr" className="font-mono text-xs tabular-nums text-end">
                        {c.taxId || '—'}
                      </TableCell>
                      <TableCell dir="ltr" className="tabular-nums text-end">
                        {c.phone || '—'}
                      </TableCell>
                      <TableCell>{c.city || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="suppliers">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>اسم المورد</TableHead>
                    <TableHead>الرقم الضريبي</TableHead>
                    <TableHead>الهاتف</TableHead>
                    <TableHead>المدينة</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="font-semibold">{s.name}</TableCell>
                      <TableCell dir="ltr" className="font-mono text-xs tabular-nums text-end">
                        {s.taxId || '—'}
                      </TableCell>
                      <TableCell dir="ltr" className="tabular-nums text-end">
                        {s.phone || '—'}
                      </TableCell>
                      <TableCell>{s.city || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!openType} onOpenChange={(o) => !o && setOpenType(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {openType === 'SUPPLIER' ? 'إضافة مورد جديد' : 'إضافة عميل / بنك تمويل / مالك أمانة'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label>الاسم *</Label>
              <Input
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            {openType === 'CUSTOMER' && (
              <div className="space-y-1">
                <Label>التصنيف</Label>
                <Select
                  value={form.customerType}
                  onValueChange={(v) => setForm((f) => ({ ...f, customerType: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INDIVIDUAL">فرد (B2C)</SelectItem>
                    <SelectItem value="COMPANY">شركة / مؤسسة (B2B)</SelectItem>
                    <SelectItem value="FINANCE_BANK">بنك / شركة تمويل</SelectItem>
                    <SelectItem value="CONSIGNOR">مالك سيارة أمانة</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>الرقم الضريبي (15 رقم)</Label>
                <Input
                  dir="ltr"
                  maxLength={15}
                  className="font-mono tabular-nums"
                  value={form.taxId}
                  onChange={(e) => setForm((f) => ({ ...f, taxId: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>الجوال / الهاتف</Label>
                <Input
                  dir="ltr"
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpenType(null)}>
                إلغاء
              </Button>
              <Button type="submit">حفظ</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
