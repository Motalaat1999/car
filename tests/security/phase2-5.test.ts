import crypto from 'crypto';
import { describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { maskSensitiveFields } from '@/lib/privacy';
import { generateTotpCode, generateTotpSecret, verifyTotpCode } from '@/lib/security/totp';
import { verifyMoyasarWebhookSignature } from '@/lib/payments/gateway';
import { buildWhatsAppLink, normalizeSaudiPhone } from '@/lib/notifications/whatsapp';
import { signWebhookPayload } from '@/lib/webhooks/dispatcher';

const { findManyMock } = vi.hoisted(() => ({
  findManyMock: vi.fn(async (args?: unknown) => {
    void args;
    return [
      {
        id: 1,
        make: 'تويوتا',
        model: 'كامري',
        year: 2025,
        color: 'أبيض',
        condition: 'NEW',
        mileage: 0,
        suggestedSalePrice: '125000.00',
        status: 'AVAILABLE',
        branch: { id: 1, nameAr: 'الرياض', city: 'الرياض', phone: '0112345678' },
        brand: null,
        media: [],
      },
    ];
  }),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    vehicle: {
      findMany: findManyMock,
      findFirst: vi.fn(async () => null),
    },
  },
}));

describe('Phase 2–5 Security, Privacy, Payments & Integrations', () => {
  it('public showroom endpoint strictly excludes internal cost & supplier fields', async () => {
    const { GET } = await import('@/app/api/public/showroom/route');
    const req = new NextRequest('http://localhost:3000/api/public/showroom');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const callArg = findManyMock.mock.calls[0]?.[0] as unknown as {
      select: Record<string, unknown>;
    };
    expect(callArg.select.originalPurchasePrice).toBeUndefined();
    expect(callArg.select.capitalizedExpenses).toBeUndefined();
    expect(callArg.select.supplierId).toBeUndefined();
    expect(callArg.select.notes).toBeUndefined();

    const body = (await res.json()) as Array<Record<string, unknown>>;
    expect(body[0].originalPurchasePrice).toBeUndefined();
    expect(body[0].capitalizedExpenses).toBeUndefined();
  });

  it('PDPL maskSensitiveFields masks national IDs, phones, and emails', () => {
    const sample = {
      name: 'أحمد',
      nationalId: '1012345678',
      phone: '0501234567',
      email: 'ahmed@example.com',
      driverLicense: 'DL99887766',
    };
    const masked = maskSensitiveFields(sample, false);
    expect(masked.name).toBe('أحمد');
    expect(masked.nationalId).not.toBe(sample.nationalId);
    expect(masked.nationalId).toContain('*');
    expect(masked.phone).toContain('*');
    expect(masked.email).toContain('@example.com');
    expect(masked.email).not.toBe(sample.email);

    const unmasked = maskSensitiveFields(sample, true);
    expect(unmasked.nationalId).toBe(sample.nationalId);
  });

  it('TOTP generates and verifies valid 6-digit RFC 6238 tokens', () => {
    const secret = generateTotpSecret();
    const code = generateTotpCode(secret);
    expect(code).toMatch(/^\d{6}$/);
    expect(verifyTotpCode(secret, code)).toBe(true);
    expect(verifyTotpCode(secret, '000000')).toBe(code === '000000');
  });

  it('Moyasar webhook HMAC signature verification rejects invalid signatures', () => {
    const raw = JSON.stringify({ id: 'pay_123', status: 'paid', amount: 10000 });
    const secret = 'test_webhook_secret';
    const validSig = crypto.createHmac('sha256', secret).update(raw).digest('hex');

    expect(verifyMoyasarWebhookSignature(raw, validSig, secret)).toBe(true);
    expect(verifyMoyasarWebhookSignature(raw, `sha256=${validSig}`, secret)).toBe(true);
    expect(verifyMoyasarWebhookSignature(raw, 'deadbeef', secret)).toBe(false);
    expect(verifyMoyasarWebhookSignature(raw, null, secret)).toBe(false);
  });

  it('normalizes Saudi phone numbers for WhatsApp links and signs outgoing webhooks', () => {
    expect(normalizeSaudiPhone('0501234567')).toBe('966501234567');
    expect(normalizeSaudiPhone('501234567')).toBe('966501234567');
    expect(buildWhatsAppLink('0501234567', 'مرحباً')).toContain('https://wa.me/966501234567');

    const sig = signWebhookPayload('{"event":"vehicle.sold"}', 'whsec_test');
    expect(sig).toMatch(/^[a-f0-9]{64}$/);
  });
});
