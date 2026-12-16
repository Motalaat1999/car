'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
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
import { formatDateAr, formatNum } from '@/lib/utils';

export default function JournalEntriesPage() {
  const { auth, activeBranchId, buildUrl } = useErp();
  const [entries, setEntries] = useState<
    Array<{
      id: number;
      entryNumber: string;
      entryDate: string;
      sourceType: string;
      reference: string | null;
      description: string | null;
      totalDebit: string;
      status: string;
      branch: { nameAr: string };
      lines: Array<{
        id: number;
        debit: string;
        credit: string;
        account: { code: string; nameAr: string };
      }>;
    }>
  >([]);
  const [accounts, setAccounts] = useState<Array<{ code: string; nameAr: string }>>([]);
  const [openManual, setOpenManual] = useState(false);
  const [branchId, setBranchId] = useState('');
  const [reference, setReference] = useState('');
  const [lines, setLines] = useState([
    { accountCode: '5102', debit: '', credit: '', description: '' },
    { accountCode: '1101', debit: '', credit: '', description: '' },
  ]);

  const load = useCallback(async () => {
    const [jRes, aRes] = await Promise.all([
      fetch(buildUrl('/api/journal'), { cache: 'no-store' }),
      fetch('/api/accounts', { cache: 'no-store' }),
    ]);
    if (jRes.ok) setEntries(await jRes.json());
    if (aRes.ok) setAccounts(await aRes.json());
  }, [buildUrl]);

  const effectiveBranchId =
    branchId ||
    (activeBranchId && activeBranchId !== 'ALL'
      ? activeBranchId
      : String(auth?.branches[0]?.branchId ?? ''));

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/journal', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        branchId: parseInt(effectiveBranchId, 10),
        reference: reference || 'قيد يدوي',
        description: reference || 'قيد يدوي عام',
        lines: lines.map((l) => ({
          accountCode: l.accountCode,
          debit: l.debit || 0,
          credit: l.credit || 0,
          description: l.description,
        })),
      }),
    });
    const j = await res.json();
    if (!res.ok) {
      toast.error(j.error || 'فشل ترحيل القيد');
      return;
    }
    toast.success(`تم ترحيل القيد ${j.entryNumber} بنجاح`);
    setOpenManual(false);
    setReference('');
    load();
  };

  const handleReverse = async (entryId: number, entryNumber: string) => {
    const reason = prompt(`أدخل سبب عكس القيد ${entryNumber} (التصحيح يتم عبر قيد عكسي فقط):`);
    if (!reason) return;
    const res = await fetch(`/api/journal/${entryId}/reverse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason }),
    });
    const j = await res.json();
    if (!res.ok) {
      toast.error(j.error || 'فشل عكس القيد');
      return;
    }
    toast.success(`تم توليد القيد العكسي ${j.entryNumber}`);
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">القيود اليومية (دفتر اليومية)</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            القيود المرحّلة غير قابلة للحذف أو التعديل — التصحيح يتم حصراً عبر قيد عكسي
          </p>
        </div>
        <Button onClick={() => setOpenManual(true)}>
          <Plus className="h-4 w-4" />
          قيد يومية يدوي
        </Button>
      </div>

      <div className="space-y-3">
        {entries.map((entry) => (
          <Card key={entry.id}>
            <CardHeader className="py-3 px-5 border-b border-slate-100 flex-row items-center justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold tabular-nums">
                  {entry.entryNumber}
                </span>
                <Badge variant="secondary">{entry.branch.nameAr}</Badge>
                <Badge variant="in_transit">{entry.sourceType}</Badge>
                <Badge variant={entry.status === 'POSTED' ? 'available' : 'danger'}>
                  {entry.status === 'POSTED' ? 'مرحّل' : 'معكوس'}
                </Badge>
                <span className="text-xs text-slate-500 tabular-nums">
                  {formatDateAr(entry.entryDate)}
                </span>
              </div>

              {entry.status === 'POSTED' && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleReverse(entry.id, entry.entryNumber)}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  عكس القيد
                </Button>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>الحساب</TableHead>
                    <TableHead className="text-end">مدين</TableHead>
                    <TableHead className="text-end">دائن</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entry.lines.map((line) => (
                    <TableRow key={line.id}>
                      <TableCell className="text-xs">
                        <span className="font-mono text-slate-400 me-2">{line.account.code}</span>
                        <span className="font-medium">{line.account.nameAr}</span>
                      </TableCell>
                      <TableCell className="text-end tabular-nums text-emerald-700">
                        {parseFloat(line.debit) > 0 ? formatNum(line.debit) : '—'}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {parseFloat(line.credit) > 0 ? formatNum(line.credit) : '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={openManual} onOpenChange={setOpenManual}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>إنشاء قيد يومية يدوي متزن</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateManual} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>الفرع *</Label>
                <Select value={effectiveBranchId} onValueChange={setBranchId}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {auth?.branches.map((b) => (
                      <SelectItem key={b.branchId} value={String(b.branchId)}>
                        {b.branchNameAr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>البيان / المرجع</Label>
                <Input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder="مصروف إيجار المعرض..."
                />
              </div>
            </div>

            {lines.map((l, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                <div className="col-span-6">
                  <Select
                    value={l.accountCode}
                    onValueChange={(v) =>
                      setLines((prev) =>
                        prev.map((x, i) => (i === idx ? { ...x, accountCode: v } : x))
                      )
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {accounts.map((a) => (
                        <SelectItem key={a.code} value={a.code}>
                          {a.code} — {a.nameAr}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Input
                  className="col-span-3 tabular-nums"
                  type="number"
                  step="0.01"
                  placeholder="مدين"
                  value={l.debit}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, debit: e.target.value } : x))
                    )
                  }
                />
                <Input
                  className="col-span-3 tabular-nums"
                  type="number"
                  step="0.01"
                  placeholder="دائن"
                  value={l.credit}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, credit: e.target.value } : x))
                    )
                  }
                />
              </div>
            ))}

            <div className="flex justify-between pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setLines((p) => [...p, { accountCode: '1101', debit: '', credit: '', description: '' }])
                }
              >
                + إضافة سطر
              </Button>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setOpenManual(false)}>
                  إلغاء
                </Button>
                <Button type="submit">ترحيل القيد</Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
