'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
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

export default function ChartOfAccountsPage() {
  const [accounts, setAccounts] = useState<
    Array<{
      id: number;
      code: string;
      nameAr: string;
      nameEn: string;
      type: string;
      normalSide: string;
      isSystem: boolean;
    }>
  >([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ code: '', nameAr: '', nameEn: '', type: 'EXPENSE' });

  const load = useCallback(async () => {
    const res = await fetch('/api/accounts', { cache: 'no-store' });
    if (res.ok) setAccounts(await res.json());
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/accounts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const j = await res.json();
    if (!res.ok) {
      toast.error(j.error || 'فشل إضافة الحساب');
      return;
    }
    toast.success('تم إضافة الحساب إلى الشجرة الموحدة');
    setOpen(false);
    setForm({ code: '', nameAr: '', nameEn: '', type: 'EXPENSE' });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">شجرة الحسابات الموحدة</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            الدليل المحاسبي الموحد لجميع الفروع متضمناً حساب 1107 (سيارات في الطريق)
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          إضافة حساب فرعي
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>الحسابات ({accounts.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>الكود</TableHead>
                <TableHead>الاسم بالعربية</TableHead>
                <TableHead>الاسم بالإنجليزية</TableHead>
                <TableHead>التصنيف</TableHead>
                <TableHead>الطبيعة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {accounts.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="font-mono text-xs font-bold tabular-nums">
                    {a.code}
                  </TableCell>
                  <TableCell className="font-medium">{a.nameAr}</TableCell>
                  <TableCell className="text-xs text-slate-500">{a.nameEn}</TableCell>
                  <TableCell>
                    <Badge variant="secondary">{a.type}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={a.normalSide === 'DEBIT' ? 'in_transit' : 'available'}>
                      {a.normalSide === 'DEBIT' ? 'مدين' : 'دائن'}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>إضافة حساب جديد</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>رقم الحساب *</Label>
                <Input
                  required
                  dir="ltr"
                  className="font-mono tabular-nums"
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>التصنيف *</Label>
                <Select
                  value={form.type}
                  onValueChange={(v) => setForm((f) => ({ ...f, type: v }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ASSET">أصل (ASSET)</SelectItem>
                    <SelectItem value="LIABILITY">التزام (LIABILITY)</SelectItem>
                    <SelectItem value="EQUITY">حقوق ملكية (EQUITY)</SelectItem>
                    <SelectItem value="REVENUE">إيراد (REVENUE)</SelectItem>
                    <SelectItem value="EXPENSE">مصروف (EXPENSE)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>اسم الحساب بالعربية *</Label>
              <Input
                required
                value={form.nameAr}
                onChange={(e) => setForm((f) => ({ ...f, nameAr: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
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
