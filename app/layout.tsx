import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import { IBM_Plex_Sans_Arabic } from 'next/font/google';
import { Toaster } from 'sonner';
import { ErpProvider } from '@/components/providers/ErpProvider';
import { AppShell } from '@/components/layout/AppShell';
import { PwaRegister } from '@/components/providers/PwaRegister';
import './globals.css';

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ibm-arabic',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AutoERP — نظام إدارة معارض السيارات متعدد الفروع',
  description:
    'نظام إدارة موارد معارض السيارات متعدد الفروع مع المحاسبة المزدوجة والامتثال الضريبي ZATCA المرحلة الثانية.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ar" dir="rtl" className={ibmPlexArabic.variable}>
      <body className="font-sans bg-slate-50 text-slate-900">
        <Suspense fallback={<div className="min-h-screen bg-slate-50" />}>
          <ErpProvider>
            <AppShell>{children}</AppShell>
          </ErpProvider>
        </Suspense>
        <PwaRegister />
        <Toaster position="top-center" richColors dir="rtl" />
      </body>
    </html>
  );
}
