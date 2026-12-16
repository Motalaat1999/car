import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, requireRole, resolveBranchScope } from '@/lib/auth';
import { BranchTransferService } from '@/lib/transfers/BranchTransferService';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    const { id } = await context.params;
    const transferId = parseInt(id, 10);
    const body = await request.json();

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
      transportCost: body.transportCost ?? 0,
      cashAccountId: body.cashAccountId ? parseInt(body.cashAccountId, 10) : null,
      notes: body.notes,
      userId: scope.userId,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
