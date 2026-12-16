'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Wallet } from 'lucide-react';
import { useErp } from '@/components/providers/ErpProvider';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatSAR } from '@/lib/utils';

export default function BranchCashAccountsPage() {
  const { activeBranchId, buildUrl } = useErp();
  const [accounts, setAccounts] = useState<
    Array<{
      id: number;
      code: string;
      nameAr: string;
      type: string;
      balance: string;
      branch: { nameAr: string };
    }>
  >([]);

  const load = useCallback(async () => {
    const res = await fetch(buildUrl('/api/cash-accounts'), { cache: 'no-store' });
    if (res.ok) setAccounts(await res.json());
  }, [buildUrl]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load, activeBranchId]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900">الصناديق والبنوك والعُهد الفرعية</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          الأرصدة النقدية والبنكية المعزولة لكل فرع
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {accounts.map((ca) => (
          <Card key={ca.id}>
            <CardHeader className="pb-2 flex-row items-start justify-between">
              <div>
                <CardTitle className="text-sm flex items-center gap-2">
                  <Wallet className="h-4 w-4 text-slate-600" />
                  {ca.nameAr}
                </CardTitle>
                <CardDescription className="font-mono text-xs mt-1">
                  {ca.code} • {ca.branch.nameAr}
                </CardDescription>
              </div>
              <Badge variant="secondary">{ca.type}</Badge>
            </CardHeader>
            <CardContent className="text-2xl font-bold tabular-nums text-slate-900">
              {formatSAR(ca.balance)}
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
