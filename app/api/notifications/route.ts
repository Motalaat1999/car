import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { handleApiError, resolveBranchScope } from '@/lib/auth';

const markReadSchema = z.object({
  id: z.coerce.number().int().positive().optional(),
  markAll: z.boolean().optional(),
});

async function syncOperationalNotifications(branchFilterIds: number[]) {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 86_400_000);
  const in30Days = new Date(now.getTime() + 30 * 86_400_000);
  const ago60Days = new Date(now.getTime() - 60 * 86_400_000);

  const [pendingApprovals, dueChecks, expiringDocs, stagnantVehicles] = await Promise.all([
    prisma.approvalRequest.findMany({
      where: { branchId: { in: branchFilterIds }, status: 'PENDING' },
      take: 10,
    }),
    prisma.postDatedCheck.findMany({
      where: { branchId: { in: branchFilterIds }, status: 'PENDING', dueDate: { lte: in7Days } },
      take: 10,
    }),
    prisma.documentArchive.findMany({
      where: { branchId: { in: branchFilterIds }, expiresAt: { not: null, lte: in30Days } },
      take: 10,
    }),
    prisma.vehicle.findMany({
      where: {
        branchId: { in: branchFilterIds },
        status: { in: ['AVAILABLE', 'RESERVED'] },
        purchaseDate: { lte: ago60Days },
      },
      select: { id: true, branchId: true, vin: true, make: true, model: true, purchaseDate: true },
      take: 10,
    }),
  ]);

  const candidates: Array<{
    branchId: number;
    type: string;
    title: string;
    message: string;
    link: string;
    dedupeKey: string;
  }> = [];

  for (const a of pendingApprovals) {
    candidates.push({
      branchId: a.branchId,
      type: 'APPROVAL_PENDING',
      title: 'طلب موافقة معلق',
      message: `طلب ${a.actionType} (${a.entityType} #${a.entityId}) بانتظار البت.`,
      link: '/approvals',
      dedupeKey: `approval-pending-${a.id}`,
    });
  }
  for (const c of dueChecks) {
    candidates.push({
      branchId: c.branchId,
      type: 'CHECK_DUE',
      title: 'شيك مستحق قريباً',
      message: `شيك رقم ${c.checkNumber} (${c.bankName}) بمبلغ ${c.amount} ر.س يستحق في ${c.dueDate.toISOString().slice(0, 10)}.`,
      link: '/checks',
      dedupeKey: `check-due-${c.id}`,
    });
  }
  for (const d of expiringDocs) {
    candidates.push({
      branchId: d.branchId,
      type: 'DOC_EXPIRING',
      title: 'وثيقة قريبة الانتهاء',
      message: `الوثيقة ${d.docType} (${d.entityType} #${d.entityId}) تنتهي بتاريخ ${d.expiresAt?.toISOString().slice(0, 10)}.`,
      link: '/vehicles',
      dedupeKey: `doc-exp-${d.id}`,
    });
  }
  for (const v of stagnantVehicles) {
    candidates.push({
      branchId: v.branchId,
      type: 'STAGNANT_VEHICLE',
      title: 'سيارة راكدة (+60 يوماً)',
      message: `${v.make} ${v.model} (${v.vin}) تجاوزت 60 يوماً في المخزون.`,
      link: `/vehicles/${v.id}`,
      dedupeKey: `stagnant-veh-${v.id}`,
    });
  }

  for (const item of candidates) {
    await prisma.notification.upsert({
      where: { dedupeKey: item.dedupeKey },
      update: {},
      create: item,
    });
  }
}

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    await syncOperationalNotifications(scope.branchFilterIds);

    const where = {
      OR: [{ branchId: { in: scope.branchFilterIds } }, { branchId: null }],
    };

    const [items, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where,
        orderBy: [{ isRead: 'asc' }, { createdAt: 'desc' }],
        take: 30,
      }),
      prisma.notification.count({ where: { ...where, isRead: false } }),
    ]);

    return NextResponse.json({ items, unreadCount });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const body = markReadSchema.parse(await request.json());

    if (body.markAll) {
      await prisma.notification.updateMany({
        where: {
          OR: [{ branchId: { in: scope.branchFilterIds } }, { branchId: null }],
          isRead: false,
        },
        data: { isRead: true, readAt: new Date() },
      });
      return NextResponse.json({ ok: true });
    }

    if (body.id) {
      await prisma.notification.updateMany({
        where: {
          id: body.id,
          OR: [{ branchId: { in: scope.branchFilterIds } }, { branchId: null }],
        },
        data: { isRead: true, readAt: new Date() },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
