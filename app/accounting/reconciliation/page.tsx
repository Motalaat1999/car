'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, FileCheck2, RefreshCw, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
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
import { formatDateAr, formatSAR } from '@/lib/utils';

interface CashAccountOption {
  id: number;
  branchId: number;
  nameAr: string;
  type: string;
  balance: string;
  branch: { nameAr: string };
}

interface StatementLine {
  id: number;
  statementDate: string;
  reference: string | null;
  description: string;
  debit: string;
  credit: string;
  status: string;
  matchedJournalLineId: number | null;
}

interface JournalCandidate {
  id: number;
  debit: string;
  credit: string;
  description: string | null;
  isMatched: boolean;
  journalEntry: { entryNumber: string; entryDate: string; reference: string | null };
}

export default function BankReconciliationPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [cashAccounts, setCashAccounts] = useState<CashAccountOption[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [statementLines, setStatementLines] = useState<StatementLine[]>([]);
  const [journalLines, setJournalLines] = useState<JournalCandidate[]>([]);
  const [summary, setSummary] = useState({
    bookBalance: '0.00',
    statementBalance: '0.00',
    difference: '0.00',
    unmatchedCount: 0,
  });

  const [csvText, setCsvText] = useState('');
  const [manualForm, setManualForm] = useState({
    statementDate: new Date().toISOString().slice(0, 10),
    reference: '',
    description: '',
    debit: '0',
    credit: '0',
  });
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    const res = await fetch(
      buildUrl('/api/reconciliation', selectedAccountId ? { cashAccountId: selectedAccountId } : undefined),
      { cache: 'no-store' }
    );
    if (!res.ok) return;
    const d = await res.json();
    setCashAccounts(d.cashAccounts || []);
    if (!selectedAccountId && d.selectedAccountId) {
      setSelectedAccountId(String(d.selectedAccountId));
    }
    setStatementLines(d.statementLines || []);
    setJournalLines(d.journalLines || []);
    if (d.summary) setSummary(d.summary);
  }, [buildUrl, selectedAccountId]);

  useEffect(() => {
    const id = setTimeout(() => { void loadData(); }, 0);
    return () => clearTimeout(id);
  }, [loadData, activeBranchId]);

  const currentAccount = cashAccounts.find((c) => String(c.id) === selectedAccountId);

  const handleAddLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAccount) return;
    setBusy(true);
    try {
      const res = await fetch('/api/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'IMPORT',
          branchId: currentAccount.branchId,
          cashAccountId: currentAccount.id,
          lines: [manualForm],
        }),
      });
      if (!res.ok) {
        const d = await res.json();
        toast.error(d.error || 'تعذر إضافة السطر');
        return;
      }
      toast.success('تم إدراج حركة كشف الحساب');
      setManualForm((f) => ({ ...f, reference: '', description: '', debit: '0', credit: '0' }));
      void loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async () => {
    if (!currentAccount || !csvText.trim()) return;
    const rows = csvText
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split(',').map((s) => s.trim()))
      .filter((parts) => parts.length >= 4 && !Number.isNaN(Date.parse(parts[0])))
      .map((parts) => ({
        statementDate: parts[0],
        reference: parts[1] || '',
        description: parts[2] || 'حركة بنكية',
        debit: Number(parts[3] || 0),
        credit: Number(parts[4] || 0),
      }));
    if (rows.length === 0) {
      toast.error('صيغة CSV غير صالحة. المتوقع: date,reference,description,debit,credit');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'IMPORT',
          branchId: currentAccount.branchId,
          cashAccountId: currentAccount.id,
          lines: rows,
        }),
      });
      const d = await res.json();
      if (!res.ok) return toast.error(d.error || 'تعذر الاستيراد');
      toast.success(`تم استيراد ${d.imported} حركة من الكشف البنكي`);
      setCsvText('');
      void loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleAutoMatch = async () => {
    if (!currentAccount) return;
    setBusy(true);
    try {
      const res = await fetch('/api/reconciliation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'AUTO_MATCH',
          branchId: currentAccount.branchId,
          cashAccountId: currentAccount.id,
        }),
      });
      const d = await res.json();
      if (!res.ok) return toast.error(d.error || 'تعذر تشغيل المطابقة');
      toast.success(`تمت مطابقة ${d.matchedCount} حركة آلياً`);
      void loadData();
    } finally {
      setBusy(false);
    }
  };

  const handleLineAction = async (id: number, action: 'MATCH' | 'UNMATCH' | 'IGNORE', journalLineId?: number) => {
    const res = await fetch('/api/reconciliation', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, action, journalLineId }),
    });
    if (res.ok) {
      toast.success('تم تحديث حالة المطابقة');
      void loadData();
    }
  };

  const unmatchedJl = journalLines.filter((j) => !j.isMatched);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <FileCheck2 className="h-6 w-6 text-indigo-600" />
            المطابقة البنكية (Bank Reconciliation)
          </h1>
          <p className="text-sm text-slate-500">
            استيراد كشوف الحسابات البنكية ومطابقتها تلقائياً ويدوياً مع قيود الأستاذ العام
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Select value={selectedAccountId} onValueChange={setSelectedAccountId}>
            <SelectTrigger className="w-[240px]">
              <SelectValue placeholder="اختر الحساب البنكي" />
            </SelectTrigger>
            <SelectContent>
              {cashAccounts.map((ca) => (
                <SelectItem key={ca.id} value={String(ca.id)}>
                  {ca.nameAr} ({ca.branch.nameAr})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button onClick={() => void handleAutoMatch()} disabled={busy || !currentAccount}>
            <RefreshCw className="h-4 w-4 ml-1" />
            مطابقة تلقائية ذكية
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-slate-500">الرصيد الدفتري الحالي</div>
            <div className="text-xl font-bold tabular-nums mt-1">{formatSAR(summary.bookBalance)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-slate-500">صافي حركات الكشف المستورد</div>
            <div className="text-xl font-bold tabular-nums mt-1">{formatSAR(summary.statementBalance)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-slate-500">الفرق بين الدفتر والكشف</div>
            <div className="text-xl font-bold tabular-nums mt-1 text-amber-700">{formatSAR(summary.difference)}</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <div className="text-xs text-slate-500">حركات غير مطابقة</div>
            <div className="text-xl font-bold tabular-nums mt-1 text-rose-600">{summary.unmatchedCount}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-base">إدراج حركة كشف بنكي يدوياً</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={handleAddLine} className="grid grid-cols-2 gap-3">
              <div>
                <Label>التاريخ</Label>
                <Input type="date" value={manualForm.statementDate} onChange={(e) => setManualForm((f) => ({ ...f, statementDate: e.target.value }))} />
              </div>
              <div>
                <Label>المرجع</Label>
                <Input value={manualForm.reference} onChange={(e) => setManualForm((f) => ({ ...f, reference: e.target.value }))} />
              </div>
              <div className="col-span-2">
                <Label>البيان *</Label>
                <Input required value={manualForm.description} onChange={(e) => setManualForm((f) => ({ ...f, description: e.target.value }))} />
              </div>
              <div>
                <Label>مدين (خصم بنكي)</Label>
                <Input type="number" step="0.01" value={manualForm.debit} onChange={(e) => setManualForm((f) => ({ ...f, debit: e.target.value }))} />
              </div>
              <div>
                <Label>دائن (إيداع بنكي)</Label>
                <Input type="number" step="0.01" value={manualForm.credit} onChange={(e) => setManualForm((f) => ({ ...f, credit: e.target.value }))} />
              </div>
              <Button type="submit" disabled={busy || !currentAccount} className="col-span-2">إضافة السطر</Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Upload className="h-4 w-4" />
              استيراد جماعي (CSV: YYYY-MM-DD,Ref,Description,Debit,Credit)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <Textarea
              rows={5}
              dir="ltr"
              placeholder={'2026-12-19,REF-101,تحويل عميل,0,125000\n2026-12-19,FEE-01,رسوم بنكية,150,0'}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
            />
            <Button onClick={() => void handleImportCsv()} disabled={busy || !csvText.trim() || !currentAccount}>
              استيراد كشف الحساب
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">بنود كشف الحساب البنكي ({statementLines.length})</CardTitle></CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>التاريخ</TableHead>
                <TableHead>المرجع والبيان</TableHead>
                <TableHead>مدين (خصم)</TableHead>
                <TableHead>دائن (إيداع)</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>إجراء المطابقة</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {statementLines.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-slate-400">
                    لا توجد بنود مستوردة لهذا الحساب بعد.
                  </TableCell>
                </TableRow>
              ) : (
                statementLines.map((sl) => (
                  <TableRow key={sl.id}>
                    <TableCell className="text-xs tabular-nums">{formatDateAr(sl.statementDate)}</TableCell>
                    <TableCell>
                      <div className="font-medium text-sm">{sl.description}</div>
                      {sl.reference ? <div className="text-xs font-mono text-slate-400">{sl.reference}</div> : null}
                    </TableCell>
                    <TableCell className="tabular-nums text-rose-600">{formatSAR(sl.debit)}</TableCell>
                    <TableCell className="tabular-nums text-emerald-700">{formatSAR(sl.credit)}</TableCell>
                    <TableCell>
                      <Badge variant={sl.status === 'MATCHED' ? 'available' : sl.status === 'IGNORED' ? 'secondary' : 'reserved'}>
                        {sl.status === 'MATCHED' ? 'مطابق' : sl.status === 'IGNORED' ? 'متجاهل' : 'معلق'}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {sl.status === 'UNMATCHED' && unmatchedJl.length > 0 ? (
                          <Select onValueChange={(jlId) => void handleLineAction(sl.id, 'MATCH', Number(jlId))}>
                            <SelectTrigger className="h-8 w-[180px] text-xs">
                              <SelectValue placeholder="ربط بقيد دفتري..." />
                            </SelectTrigger>
                            <SelectContent>
                              {unmatchedJl.slice(0, 25).map((jl) => (
                                <SelectItem key={jl.id} value={String(jl.id)}>
                                  {jl.journalEntry.entryNumber} ({Number(jl.debit) > 0 ? `+${jl.debit}` : `-${jl.credit}`})
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : null}
                        {sl.status === 'UNMATCHED' ? (
                          <Button size="sm" variant="ghost" onClick={() => void handleLineAction(sl.id, 'IGNORE')}>
                            تجاهل
                          </Button>
                        ) : (
                          <Button size="sm" variant="outline" onClick={() => void handleLineAction(sl.id, 'UNMATCH')}>
                            <CheckCircle2 className="h-3.5 w-3.5 ml-1" />
                            فك الربط
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
