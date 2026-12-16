'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import {
  ArrowLeft,
  Building2,
  Car,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { useErp } from '@/components/providers/ErpProvider';

const CAR_THUMBS = [
  '/images/car-suv.jpg',
  '/images/car-sedan.jpg',
  '/images/car-coupe.jpg',
  '/images/car-ev.jpg',
  '/images/login-showroom.jpg',
  '/images/login-car-detail.jpg',
];

const MOSAIC_ROWS = Array.from({ length: 12 }, (_, rowIdx) =>
  Array.from({ length: 20 }, (__, colIdx) => {
    const idx = (rowIdx * 5 + colIdx) % CAR_THUMBS.length;
    return {
      id: `${rowIdx}-${colIdx}`,
      src: CAR_THUMBS[idx],
      alt: `معرض سيارات AutoERP ${idx + 1}`,
    };
  })
);

const FEATURE_PILLS = [
  { icon: Building2, label: 'عزل الفروع RBAC' },
  { icon: ShieldCheck, label: 'فوترة ZATCA 2' },
  { icon: Sparkles, label: 'محاسبة مزدوجة' },
];

export default function LoginPage() {
  const router = useRouter();
  const { refreshAuth } = useErp();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || 'فشل تسجيل الدخول');
        return;
      }
      await refreshAuth();
      toast.success('مرحباً بك في AutoERP');
      router.replace('/');
    } catch {
      toast.error('تعذر الاتصال بالخادم');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-950 flex flex-col justify-between p-5 sm:p-8">
      {/* Background mosaic of very small car thumbnails */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden select-none"
      >
        <div className="absolute -inset-12 flex flex-col justify-center gap-2.5 -rotate-3 scale-105 opacity-55">
          {MOSAIC_ROWS.map((row, rowIdx) => (
            <div
              key={rowIdx}
              className="flex items-center justify-center gap-2.5"
              style={{
                transform: rowIdx % 2 === 0 ? 'translateX(16px)' : 'translateX(-16px)',
              }}
            >
              {row.map((tile) => (
                <div
                  key={tile.id}
                  className="relative h-10 w-16 sm:h-12 sm:w-20 shrink-0 rounded-lg overflow-hidden border border-white/15 bg-slate-900/80 shadow-sm"
                >
                  <Image
                    src={tile.src}
                    alt={tile.alt}
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Modern ambient glow & legibility scrim */}
        <div className="absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/60 to-slate-950/85" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(14,165,233,0.16)_0%,rgba(15,23,42,0.72)_55%,rgba(2,6,23,0.92)_100%)]" />
      </div>

      {/* Top minimal glass bar */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-3 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15 px-3.5 py-2 shadow-lg">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-sky-400 to-indigo-500 text-white flex items-center justify-center shadow-inner">
            <Car className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-white leading-tight tracking-tight">AutoERP</div>
            <div className="text-[11px] text-slate-300">إدارة معارض السيارات الذكية</div>
          </div>
        </div>

        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 backdrop-blur-md border border-emerald-400/25 px-3.5 py-1.5 text-xs font-medium text-emerald-300">
          <ShieldCheck className="h-3.5 w-3.5" />
          <span>ZATCA Phase 2</span>
        </div>
      </header>

      {/* Centered modern glassmorphic login card */}
      <main className="relative z-10 my-auto py-8 w-full max-w-[430px] mx-auto">
        <div className="rounded-3xl bg-white/95 backdrop-blur-2xl border border-white/40 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.7)] p-7 sm:p-9 space-y-6">
          <div className="space-y-2 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-700">
              <Lock className="h-3 w-3 text-sky-600" />
              <span>بوابة الدخول الموحدة</span>
            </div>
            <h1 className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900">
              مرحباً بعودتك
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
              سجّل الدخول بحسابك الوظيفي للوصول إلى المخزون والمبيعات والقيود المالية.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email" className="text-xs font-semibold text-slate-700">
                البريد الإلكتروني
              </Label>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute start-3.5 top-3.5" />
                <Input
                  id="email"
                  type="email"
                  dir="ltr"
                  autoComplete="email"
                  placeholder="name@dealership.sa"
                  className="ps-10 h-11 rounded-xl border-slate-200 bg-slate-50/80 focus:bg-white transition-colors"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password" className="text-xs font-semibold text-slate-700">
                كلمة المرور
              </Label>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute start-3.5 top-3.5" />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="ps-10 pe-10 h-11 rounded-xl border-slate-200 bg-slate-50/80 focus:bg-white transition-colors"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((s) => !s)}
                  className="absolute end-3.5 top-3 text-slate-400 hover:text-slate-700 cursor-pointer"
                  aria-label="إظهار أو إخفاء كلمة المرور"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              size="lg"
              className="w-full h-11 rounded-xl text-sm font-semibold mt-2 bg-slate-900 hover:bg-slate-800 shadow-lg shadow-slate-900/20"
              disabled={submitting}
            >
              <span>{submitting ? 'جاري التحقق...' : 'تسجيل الدخول'}</span>
              {!submitting && <ArrowLeft className="h-4 w-4" />}
            </Button>
          </form>

          <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-center gap-2">
            {FEATURE_PILLS.map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-1.5 rounded-full bg-slate-100/90 px-2.5 py-1 text-[11px] font-medium text-slate-600"
              >
                <Icon className="h-3 w-3 text-sky-600" />
                {label}
              </span>
            ))}
          </div>
        </div>
      </main>

      {/* Bottom minimal footer */}
      <footer className="relative z-10 max-w-6xl w-full mx-auto text-[11px] text-slate-400 flex items-center justify-between">
        <span>AutoERP Multi-Branch Enterprise</span>
        <span className="tabular-nums">2026 ©</span>
      </footer>
    </div>
  );
}
