import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { handleApiError, logAudit, requireRole, resolveBranchScope } from '@/lib/auth';

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const scope = await resolveBranchScope(request);
    requireRole(scope, ['SUPER_ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SALES_REP']);
    const { id } = await context.params;
    const leadId = parseInt(id, 10);

    const result = await prisma.$transaction(async (tx) => {
      const lead = await tx.lead.findFirst({
        where: { id: leadId, branchId: { in: scope.branchFilterIds } },
      });
      if (!lead) throw new Error('العميل المحتمل غير موجود.');

      let customerId = lead.customerId;
      let customer = null;
      if (!customerId) {
        customer = await tx.customer.create({
          data: {
            name: lead.fullName,
            phone: lead.phone,
            customerType: 'INDIVIDUAL',
          },
        });
        customerId = customer.id;
      } else {
        customer = await tx.customer.findUnique({ where: { id: customerId } });
      }

      const updatedLead = await tx.lead.update({
        where: { id: leadId },
        data: { customerId, stage: lead.stage === 'NEW' ? 'CONTACTED' : lead.stage },
      });

      await logAudit(tx, {
        userId: scope.userId,
        branchId: lead.branchId,
        action: 'CONVERT_LEAD',
        entity: 'Lead',
        entityId: leadId,
        after: { customerId },
        ipAddress: scope.ipAddress,
      });

      return { lead: updatedLead, customer };
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
