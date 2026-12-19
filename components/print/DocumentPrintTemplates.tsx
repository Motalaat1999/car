'use client';

import React from 'react';
import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface PrintDocumentProps {
  title: string;
  documentNumber: string;
  branchName: string;
  date: string;
  partyLabel: string;
  partyName: string;
  rows: Array<{ label: string; value: string }>;
  totalLabel?: string;
  totalValue?: string;
  notes?: string | null;
  qrDataUrl?: string | null;
}

/**
 * Reusable A4 RTL Arabic Print Template (Quotes, Deposits, Vouchers, Invoices with ZATCA QR, Sales Contracts).
 */
export function PrintA4Template(props: PrintDocumentProps) {
  return (
    <div dir="rtl" className="bg-white text-slate-900 rounded-xl border border-slate-200 p-6 space-y-6 print:border-0 print:p-0">
      <div className="flex items-start justify-between border-b border-slate-300 pb-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold">{props.title}</h2>
          <p className="text-sm text-slate-600">{props.branchName}</p>
        </div>
        <div className="text-left space-y-1">
          <div className="text-sm font-mono font-semibold">{props.documentNumber}</div>
          <div className="text-xs text-slate-500">{props.date}</div>
        </div>
      </div>

      <div className="rounded-lg bg-slate-50 p-3 flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-500">{props.partyLabel}</div>
          <div className="font-semibold">{props.partyName}</div>
        </div>
        {props.qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={props.qrDataUrl} alt="ZATCA QR" className="h-24 w-24 border rounded p-1 bg-white" />
        ) : null}
      </div>

      <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
        {props.rows.map((r, idx) => (
          <div key={idx} className="flex items-center justify-between px-4 py-2.5 text-sm">
            <span className="text-slate-600">{r.label}</span>
            <span className="font-medium font-mono">{r.value}</span>
          </div>
        ))}
        {props.totalLabel && props.totalValue ? (
          <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white font-bold rounded-b-lg">
            <span>{props.totalLabel}</span>
            <span className="font-mono">{props.totalValue}</span>
          </div>
        ) : null}
      </div>

      {props.notes ? (
        <div className="text-xs text-slate-600 border-t border-dashed pt-3">
          <strong>ملاحظات:</strong> {props.notes}
        </div>
      ) : null}

      <div className="flex items-center justify-between pt-6 text-xs text-slate-500">
        <div>توقيع المستلم: ____________________</div>
        <div>توقيع وختم المعرض: ____________________</div>
      </div>

      <div className="print:hidden flex justify-end pt-2">
        <Button type="button" onClick={() => window.print()} variant="outline" size="sm">
          <Printer className="h-4 w-4 ml-2" />
          طباعة A4
        </Button>
      </div>
    </div>
  );
}
