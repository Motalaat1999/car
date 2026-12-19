'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';

export function VinScannerDialog({
  open,
  onOpenChange,
  onDetected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (vin: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let controls: { stop: () => void } | null = null;

    const startScan = async () => {
      setError('');
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser');
        if (cancelled || !videoRef.current) return;
        const reader = new BrowserMultiFormatReader();
        controls = await reader.decodeFromVideoDevice(undefined, videoRef.current, (result) => {
          if (!result || cancelled) return;
          const cleaned = result.getText().trim().toUpperCase().replace(/[^A-HJ-NPR-Z0-9]/g, '');
          if (cleaned.length >= 11) {
            onDetected(cleaned.slice(0, 17));
            onOpenChange(false);
          }
        });
      } catch {
        if (!cancelled) {
          setError('تعذر تشغيل الكاميرا. تأكد من منح صلاحية الكاميرا في المتصفح.');
        }
      }
    };

    void startScan();
    return () => {
      cancelled = true;
      try {
        controls?.stop();
      } catch {
        // ignore cleanup error
      }
    };
  }, [open, onDetected, onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-4 w-4 text-slate-700" />
            مسح باركود رقم الهيكل (VIN) بالكاميرا
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          {error ? (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-700">
              {error}
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-black aspect-video">
              <video ref={videoRef} className="w-full h-full object-cover" muted playsInline />
            </div>
          )}
          <p className="text-xs text-slate-500">
            وجّه الكاميرا نحو ملصق باركود رقم الشاسيه (VIN) على زجاج السيارة أو البطاقة الجمركية.
          </p>
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              إغلاق
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
