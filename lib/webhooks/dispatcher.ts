import crypto from 'crypto';
import { prisma } from '@/lib/prisma';
import { decryptSecret } from '@/lib/crypto';
import { logger } from '@/lib/logger';

export type WebhookEventName = 'vehicle.published' | 'vehicle.sold' | 'invoice.cleared';

export function signWebhookPayload(payload: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payload, 'utf8').digest('hex');
}

export async function dispatchWebhookEvent(
  event: WebhookEventName,
  data: Record<string, unknown>
): Promise<{ attempted: number; delivered: number }> {
  const subs = await prisma.webhookSubscription.findMany({
    where: { isActive: true },
  });

  let attempted = 0;
  let delivered = 0;
  const payload = JSON.stringify({ event, timestamp: new Date().toISOString(), data });

  for (const sub of subs) {
    let events: string[] = [];
    try {
      events = JSON.parse(sub.eventsJson) as string[];
    } catch {
      continue;
    }
    if (!events.includes(event) && !events.includes('*')) continue;

    attempted += 1;
    try {
      const secret = decryptSecret(sub.secretEncrypted);
      const signature = signWebhookPayload(payload, secret);
      const res = await fetch(sub.targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-AutoERP-Event': event,
          'X-AutoERP-Signature': `sha256=${signature}`,
        },
        body: payload,
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) delivered += 1;
    } catch (err) {
      logger.warn('Webhook delivery failed', { subscriptionId: sub.id, event, error: String(err) });
    }
  }

  return { attempted, delivered };
}
