import crypto from 'crypto';
import { roundMoney, type DecimalInput } from '@/lib/money';

export function buildMoyasarCheckoutPayload(params: {
  amountSar: DecimalInput;
  description: string;
  callbackUrl: string;
  metadata?: Record<string, string | number>;
}) {
  const amountHalalas = roundMoney(params.amountSar).times(100).toNumber();
  return {
    amount: Math.round(amountHalalas),
    currency: 'SAR',
    description: params.description,
    callback_url: params.callbackUrl,
    metadata: params.metadata ?? {},
    publishableKeyConfigured: Boolean(process.env.MOYASAR_PUBLISHABLE_KEY),
  };
}

export function verifyMoyasarWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secretOverride?: string
): boolean {
  const secret = (secretOverride ?? process.env.MOYASAR_WEBHOOK_SECRET ?? '').trim();
  if (!secret || !signatureHeader) return false;

  const expectedHex = crypto
    .createHmac('sha256', secret)
    .update(rawBody, 'utf8')
    .digest('hex');

  const provided = signatureHeader.replace(/^sha256=/, '').trim();
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedHex, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
