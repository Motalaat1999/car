'use client';

import React from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatNum } from '@/lib/utils';

export interface JournalPreviewLine {
  accountCode: string;
  accountNameAr: string;
  debit: string;
  credit: string;
  description?: string;
}

export function JournalPreviewDialog({
  open,
  onOpenChange,
  title,
  description,
  lines,
  totalDebit,
  totalCredit,
  confirmLabel = 'تأكيد وترحيل القيد',
  loading = false,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  lines: JournalPreviewLine[];
  totalDebit: string;
  totalCredit: string;
  confirmLabel?: string;
  loading?: boolean;
  onConfirm: () => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>

        <div className="mt-3 rounded-xl border border-slate-200 overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>رقم الحساب</TableHead>
                <TableHead>اسم الحساب</TableHead>
                <TableHead className="text-end">مدين</TableHead>
                <TableHead className="text-end">دائن</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line, idx) => (
                <TableRow key={idx}>
                  <TableCell className="font-mono text-xs tabular-nums text-slate-500">
                    {line.accountCode}
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-slate-900">{line.accountNameAr}</div>
                    {line.description && (
                      <div className="text-xs text-slate-500">{line.description}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-end tabular-nums font-medium text-emerald-700">
                    {parseFloat(line.debit) > 0 ? formatNum(line.debit) : '—'}
                  </TableCell>
                  <TableCell className="text-end tabular-nums font-medium text-slate-700">
                    {parseFloat(line.credit) > 0 ? formatNum(line.credit) : '—'}
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="bg-slate-50 font-semibold">
                <TableCell colSpan={2}>الإجمالي المتزن</TableCell>
                <TableCell className="text-end tabular-nums text-slate-900">
                  {formatNum(totalDebit)}
                </TableCell>
                <TableCell className="text-end tabular-nums text-slate-900">
                  {formatNum(totalCredit)}
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel disabled={loading}>إلغاء</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} disabled={loading}>
            {loading ? 'جاري الترحيل...' : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
