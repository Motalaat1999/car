import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { assertBranchAccess, handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';
import { toPrismaDecimal } from '@/lib/money';

const createBankApprovalSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  approvalNumber: z.string().trim().max(60).optional(),
  vehicleId: z.coerce.number().int().positive(),
  customerId: z.coerce.number().int().positive(),
  bankName: z.string().trim().min(2).max(160),
  bankTaxId: z.string().trim().max(20).optional().nullable(),
  approvedAmount: z.coerce.number().positive(),
  downPayment: z.coerce.number().min(0).optional().default(0),
  notes: z.string().max(500).optional().nullable(),
});

const patchBankApprovalSchema = z.object({
  id: z.coerce.number().int().positive(),
  status: z.enum(['PENDING', 'INVOICED', 'COLLECTED', 'CANCELLED']).optional(),
  notes: z.string().max(500).optional().nullable(),
});

export async function GET(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    const approvals = await prisma.bankApproval.findMany({
      where: { branchId: { in: scope.branchFilterIds } },
      include: {
        branch: { select: { nameAr: true, code: true } },
        vehicle: { select: { id: true, vin: true, make: true, model: true, year: true } },
        customer: { select: { id: true, name: true, phone: true } },
      },
      orderBy: { approvedAt: 'desc' },
    });
    return NextResponse.json(approvals);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = createBankApprovalSchema.parse(await request.json());
    const scope = await resolveBranchScope(request, {
      requireSingleBranch: true,
      explicitBranchId: body.branchId,
    });
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);

    const branchId = scope.activeBranchId as number;
    const count = await prisma.bankApproval.count();
    const approvalNumber = body.approvalNumber || `BNK-${new Date().getFullYear()}-${String(count + 1).padStart(4, '0')}`;

    const approval = await prisma.bankApproval.create({
      data: {
        branchId,
        approvalNumber,
        vehicleId: body.vehicleId,
        customerId: body.customerId,
        bankName: body.bankName,
        bankTaxId: body.bankTaxId || null,
        approvedAmount: toPrismaDecimal(body.approvedAmount),
        downPayment: toPrismaDecimal(body.downPayment),
        status: 'PENDING',
        notes: body.notes || null,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId,
      action: 'CREATE_BANK_APPROVAL',
      entity: 'BankApproval',
      entityId: approval.id,
      after: approval,
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(approval, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT']);

    const body = patchBankApprovalSchema.parse(await request.json());
    const id = body.id;
    const existing = await prisma.bankApproval.findUnique({ where: { id } });
    if (!existing) throw new Error('التعميد البنكي غير موجود.');
    assertBranchAccess(scope, existing.branchId);

    const updated = await prisma.bankApproval.update({
      where: { id },
      data: {
        status: body.status ?? existing.status,
        collectedAt: body.status === 'COLLECTED' ? new Date() : existing.collectedAt,
        notes: body.notes !== undefined ? body.notes : existing.notes,
      },
    });

    await logAudit(prisma, {
      userId: scope.userId,
      branchId: existing.branchId,
      action: 'UPDATE_BANK_APPROVAL',
      entity: 'BankApproval',
      entityId: updated.id,
      after: { status: updated.status },
      ipAddress: scope.ipAddress,
    });

    return NextResponse.json(updated);
  } catch (error) {
    return handleApiError(error);
  }
}
