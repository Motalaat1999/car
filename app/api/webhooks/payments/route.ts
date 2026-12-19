import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyMoyasarWebhookSignature } from '@/lib/payments/gateway';
import { postInvoicePayment } from '@/lib/accounting/AccountingService';
import { roundMoney } from '@/lib/money';
import { logger } from '@/lib/logger';

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get('x-moyasar-signature') ?? request.headers.get('x-webhook-signature');

    if (!verifyMoyasarWebhookSignature(rawBody, signature)) {
      return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 });
    }

    const payload = JSON.parse(rawBody) as {
      id?: string;
      status?: string;
      amount?: number; // halalas
      metadata?: { invoiceId?: string | number; branchId?: string | number };
    };

    const externalPaymentId = payload.id?.trim();
    if (!externalPaymentId || payload.status !== 'paid') {
      return NextResponse.json({ ignored: true });
    }

    // Idempotency check
    const existing = await prisma.invoicePayment.findUnique({
      where: { externalPaymentId },
    });
    if (existing) {
      return NextResponse.json({ duplicate: true, paymentId: existing.id });
    }

    const invoiceId = Number(payload.metadata?.invoiceId);
    if (!invoiceId || Number.isNaN(invoiceId)) {
      return NextResponse.json({ error: 'Missing invoiceId metadata.' }, { status: 400 });
    }

    const amountSar = roundMoney((payload.amount ?? 0) / 100);
    const result = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findUnique({ where: { id: invoiceId } });
      if (!invoice) throw new Error('Invoice not found');

      const res = await postInvoicePayment(tx, {
        branchId: invoice.branchId,
        invoiceId: invoice.id,
        amount: amountSar,
        paymentMethod: 'BANK_TRANSFER',
        notes: `دفعة إلكترونية Moyasar (${externalPaymentId})`,
      });

      const updatedPayment = await tx.invoicePayment.update({
        where: { id: res.payment.id },
        data: { externalPaymentId, paymentMethod: 'ONLINE' },
      });

      return updatedPayment;
    });

    return NextResponse.json({ ok: true, paymentId: result.id });
  } catch (err) {
    logger.error('Payment webhook processing error', err);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 500 });
  }
}
