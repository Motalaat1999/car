import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { prisma } from '@/lib/prisma';
import { signBranchInvoice, submitBranchInvoiceToZatca } from './ZatcaBranchService';

const QUEUE_NAME = 'zatca-b2c-reporting';

const globalQueueState = globalThis as unknown as {
  zatcaBullQueue?: Queue;
  zatcaBullWorker?: Worker;
};

function getRedisUrl(): string | undefined {
  return process.env.REDIS_URL?.trim() || undefined;
}

function getBullQueue(): Queue | null {
  const redisUrl = getRedisUrl();
  if (!redisUrl) return null;

  if (!globalQueueState.zatcaBullQueue) {
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    globalQueueState.zatcaBullQueue = new Queue(QUEUE_NAME, { connection });

    if (!globalQueueState.zatcaBullWorker) {
      globalQueueState.zatcaBullWorker = new Worker(
        QUEUE_NAME,
        async (job) => {
          const { invoiceId } = job.data as { invoiceId: number };
          await signBranchInvoice(invoiceId);
          await submitBranchInvoiceToZatca(invoiceId);
        },
        { connection: new IORedis(redisUrl, { maxRetriesPerRequest: null }) }
      );
    }
  }

  return globalQueueState.zatcaBullQueue;
}

/**
 * Dual-mode B2C Reporting dispatcher:
 * - Uses BullMQ + Redis when REDIS_URL is configured.
 * - Falls back automatically to ZatcaReportJob DB queue when Redis is unavailable.
 */
export async function enqueueB2CReporting(invoiceId: number, branchId: number): Promise<{
  mode: 'BULLMQ' | 'DB_QUEUE';
}> {
  // Always sign & generate Phase 2 QR immediately so the printed B2C invoice is ready
  await signBranchInvoice(invoiceId);

  const bullQueue = getBullQueue();
  if (bullQueue) {
    await prisma.invoice.update({
      where: { id: invoiceId },
      data: { zatcaStatus: 'QUEUED' },
    });
    await bullQueue.add(
      'report-b2c',
      { invoiceId, branchId },
      { attempts: 3, backoff: { type: 'exponential', delay: 5000 } }
    );
    return { mode: 'BULLMQ' };
  }

  // DB Queue Fallback
  await prisma.invoice.update({
    where: { id: invoiceId },
    data: { zatcaStatus: 'QUEUED' },
  });

  await prisma.zatcaReportJob.upsert({
    where: { invoiceId },
    update: {
      status: 'QUEUED',
      scheduledAt: new Date(),
    },
    create: {
      branchId,
      invoiceId,
      status: 'QUEUED',
      attempts: 0,
    },
  });

  // Trigger non-blocking background processing
  setImmediate(() => {
    processSingleDbJob(invoiceId).catch((err) =>
      console.error('[ZatcaQueue Fallback] Background report error:', err)
    );
  });

  return { mode: 'DB_QUEUE' };
}

async function processSingleDbJob(invoiceId: number) {
  const job = await prisma.zatcaReportJob.findUnique({ where: { invoiceId } });
  if (!job || job.status === 'COMPLETED') return;

  await prisma.zatcaReportJob.update({
    where: { id: job.id },
    data: { status: 'PROCESSING', attempts: job.attempts + 1 },
  });

  try {
    const invoice = await prisma.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new Error('Invoice not found');
    if (!invoice.zatcaXML) {
      await signBranchInvoice(invoiceId);
    }
    const res = await submitBranchInvoiceToZatca(invoiceId);
    await prisma.zatcaReportJob.update({
      where: { id: job.id },
      data: {
        status: res.success ? 'COMPLETED' : 'FAILED',
        lastError: res.success ? null : JSON.stringify(res.errors),
        processedAt: new Date(),
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await prisma.zatcaReportJob.update({
      where: { id: job.id },
      data: {
        status: 'FAILED',
        lastError: msg,
        processedAt: new Date(),
      },
    });
  }
}

export async function processPendingZatcaQueue(branchFilterIds?: number[]) {
  const pendingInvoices = await prisma.invoice.findMany({
    where: {
      ...(branchFilterIds ? { branchId: { in: branchFilterIds } } : {}),
      invoiceType: { in: ['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE'] },
      zatcaStatus: { in: ['PENDING', 'QUEUED'] },
    },
    take: 25,
    orderBy: { issueDate: 'asc' },
  });

  const processed: number[] = [];
  const failed: Array<{ invoiceId: number; error: unknown }> = [];

  for (const inv of pendingInvoices) {
    try {
      await signBranchInvoice(inv.id);
      const res = await submitBranchInvoiceToZatca(inv.id);
      if (res.success) {
        processed.push(inv.id);
        await prisma.zatcaReportJob.updateMany({
          where: { invoiceId: inv.id },
          data: { status: 'COMPLETED', lastError: null, processedAt: new Date() },
        });
      } else {
        failed.push({ invoiceId: inv.id, error: res.errors });
        await prisma.zatcaReportJob.updateMany({
          where: { invoiceId: inv.id },
          data: {
            status: 'FAILED',
            lastError: JSON.stringify(res.errors),
            processedAt: new Date(),
          },
        });
      }
    } catch (err) {
      failed.push({
        invoiceId: inv.id,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    queueMode: getRedisUrl() ? 'BULLMQ' : 'DB_QUEUE',
    processedCount: processed.length,
    processed,
    failedCount: failed.length,
    failed,
  };
}
