import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { BranchTransferService } from '@/lib/transfers/BranchTransferService';

const receiveTransferSchema = z.object({
  transportCost: z.coerce.number().min(0).optional().default(0),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().max(400).optional().nullable(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const transferId = parseInt(id, 10);
    const body = receiveTransferSchema.parse(await request.json().catch(() => ({})));

    const existing = await prisma.branchTransfer.findUnique({ where: { id: transferId } });
    if (!existing) {
      return NextResponse.json({ error: 'طلب التحويل غير موجود.' }, { status: 404 });
    }

    const roleAtDest = assertBranchAccess(scope, existing.toBranchId);
    if (!['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT'].includes(roleAtDest)) {
      requireRole({ ...scope, effectiveRole: roleAtDest }, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);
    }

    const updated = await BranchTransferService.receiveTransfer({
      transferId,
      toBranchId: existing.toBranchId,
      transportCost: body.transportCost,
      cashAccountId: body.cashAccountId ?? null,
      notes: body.notes ?? undefined,
      userId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
