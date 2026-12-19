'use client';

import React, { useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export default function SecurityAdminPage() {
  const [secret, setSecret] = useState('');
  const [token, setToken] = useState('');

  const setup2fa = async () => {
    const res = await fetch('/api/auth/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'SETUP' }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'تعذر الإعداد');
    setSecret(d.secret);
    toast.success('تم توليد مفتاح 2FA — أضفه إلى تطبيق المصادقة ثم أدخل الرمز');
  };

  const enable2fa = async () => {
    const res = await fetch('/api/auth/2fa', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'ENABLE', token }),
    });
    const d = await res.json();
    if (!res.ok) return toast.error(d.error || 'الرمز غير صحيح');
    toast.success('تم تفعيل المصادقة الثنائية (2FA) بنجاح');
    setToken('');
  };

  const revokeAll = async () => {
    const res = await fetch('/api/auth/sessions', { method: 'DELETE' });
    const d = await res.json();
    if (res.ok) toast.success(`تم إنهاء ${d.revokedCount} جلسة نشطة`);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <Lock className="h-6 w-6 text-slate-800" />
          الأمان والجلسات والمصادقة الثنائية (2FA)
        </h1>
        <p className="text-sm text-slate-500">حماية الحسابات عبر TOTP وإنهاء الجلسات الفوري</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">المصادقة الثنائية (TOTP)</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <Button onClick={setup2fa} variant="outline">توليد مفتاح 2FA جديد</Button>
          {secret ? (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <div className="text-xs text-slate-500">المفتاح السري (Base32):</div>
              <div className="font-mono text-sm font-bold">{secret}</div>
              <div className="flex gap-2 pt-2">
                <Input placeholder="رمز التحقق (6 أرقام)" value={token} onChange={(e) => setToken(e.target.value)} />
                <Button onClick={enable2fa}>تفعيل</Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">إدارة الجلسات النشطة</CardTitle></CardHeader>
        <CardContent>
          <Button variant="destructive" onClick={revokeAll}>
            <LogOut className="h-4 w-4 ml-2" />
            إنهاء جميع الجلسات فوراً (Revoke All)
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
