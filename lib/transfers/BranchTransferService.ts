import { prisma } from '@/lib/prisma';
import { roundMoney, toDec, toPrismaDecimal, type DecimalInput } from '@/lib/money';
import { Acc, getInventoryAccountForCondition, type AccountCode } from '@/lib/accounting/constants';
import {
  adjustCashAccountBalance,
  postJournalEntry,
  reverseJournalEntry,
  type JournalLineInput,
} from '@/lib/accounting/AccountingService';
import { logAudit } from '@/lib/auth';

export const BranchTransferService = {
  async dispatchTransfer(params: {
    vehicleId: number;
    fromBranchId: number;
    toBranchId: number;
    notes?: string;
    userId: number;
    ipAddress?: string | null;
  }) {
    if (params.fromBranchId === params.toBranchId) {
      throw new Error('لا يمكن تحويل السيارة إلى نفس الفرع.');
    }

    return prisma.$transaction(async (tx) => {
      const vehicle = await tx.vehicle.findUnique({ where: { id: params.vehicleId } });
      if (!vehicle) throw new Error('السيارة غير موجودة.');
      if (vehicle.branchId !== params.fromBranchId) {
        throw new Error('السيارة غير موجودة حالياً في الفرع المرسل.');
      }
      if (vehicle.status !== 'AVAILABLE') {
        throw new Error(`لا يمكن تحويل السيارة وهي في حالة (${vehicle.status}). يجب أن تكون متاحة.`);
      }

      const toBranch = await tx.branch.findUnique({ where: { id: params.toBranchId } });
      if (!toBranch || !toBranch.isActive) {
        throw new Error('الفرع المستلم غير موجود أو غير نشط.');
      }

      const fromBranch = await tx.branch.findUnique({ where: { id: params.fromBranchId } });
      if (!fromBranch || !fromBranch.isActive) {
        throw new Error('الفرع المرسل غير موجود أو غير نشط.');
      }

      const bookValue = roundMoney(
        toDec(vehicle.originalPurchasePrice).plus(vehicle.capitalizedExpenses)
      );

      const count = await tx.branchTransfer.count();
      const year = new Date().getFullYear();
      const transferNumber = `TRF-${year}-${String(count + 1).padStart(4, '0')}`;

      let dispatchJournalId: number | null = null;
      if (bookValue.gt(0) && vehicle.ownershipType === 'OWNED') {
        const invAccount = getInventoryAccountForCondition(vehicle.condition);
        const journal = await postJournalEntry(tx, {
          branchId: params.fromBranchId,
          sourceType: 'TRANSFER_OUT',
          sourceId: vehicle.id,
          reference: transferNumber,
          description: `صرف تحويل سيارة ${vehicle.vin} من ${fromBranch.nameAr} إلى ${toBranch.nameAr}`,
          lines: [
            {
              accountCode: Acc.VehiclesInTransit,
              debit: bookValue,
              vehicleId: vehicle.id,
              description: `سيارات في الطريق (ترانزيت) - ${vehicle.vin}`,
            },
            {
              accountCode: invAccount,
              credit: bookValue,
              vehicleId: vehicle.id,
              description: `إخراج مخزون للتحويل - ${fromBranch.nameAr}`,
            },
          ],
          createdById: params.userId,
        });
        dispatchJournalId = journal.id;
      }

      const transfer = await tx.branchTransfer.create({
        data: {
          transferNumber,
          vehicleId: vehicle.id,
          fromBranchId: params.fromBranchId,
          toBranchId: params.toBranchId,
          status: 'IN_TRANSIT',
          transportCost: toPrismaDecimal(0),
          notes: params.notes ?? null,
          dispatchedBy: params.userId,
          dispatchJournalId,
        },
        include: {
          vehicle: true,
          fromBranch: true,
          toBranch: true,
        },
      });

      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: { status: 'IN_TRANSIT' },
      });

      await logAudit(tx, {
        userId: params.userId,
        branchId: params.fromBranchId,
        action: 'TRANSFER_DISPATCH',
        entity: 'BranchTransfer',
        entityId: transfer.id,
        before: { branchId: vehicle.branchId, status: vehicle.status },
        after: { transferNumber, toBranchId: params.toBranchId, status: 'IN_TRANSIT' },
        ipAddress: params.ipAddress,
      });

      return transfer;
    });
  },

  async receiveTransfer(params: {
    transferId: number;
    toBranchId: number;
    transportCost?: DecimalInput;
    cashAccountId?: number | null;
    notes?: string;
    userId: number;
    ipAddress?: string | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.branchTransfer.findUnique({
        where: { id: params.transferId },
        include: { vehicle: true, fromBranch: true, toBranch: true },
      });

      if (!transfer) throw new Error('طلب التحويل غير موجود.');
      if (transfer.toBranchId !== params.toBranchId) {
        throw new Error('غير مصرح: هذا التحويل غير موجه لهذا الفرع.');
      }
      if (transfer.status !== 'IN_TRANSIT') {
        throw new Error(`لا يمكن استلام تحويل حالته الحالية (${transfer.status}).`);
      }

      const vehicle = transfer.vehicle;
      const transportCost = roundMoney(params.transportCost ?? 0);
      if (transportCost.lt(0)) {
        throw new Error('تكلفة السطحة لا يمكن أن تكون سالبة.');
      }

      const bookValue = roundMoney(
        toDec(vehicle.originalPurchasePrice).plus(vehicle.capitalizedExpenses)
      );
      const totalInboundInventoryValue = roundMoney(bookValue.plus(transportCost));

      let transportCreditAccount: AccountCode = Acc.AP;
      if (transportCost.gt(0) && params.cashAccountId) {
        const res = await adjustCashAccountBalance(
          tx,
          params.cashAccountId,
          params.toBranchId,
          transportCost.negated()
        );
        transportCreditAccount = res.accountCode;
      } else if (transportCost.gt(0)) {
        transportCreditAccount = Acc.Cash;
      }

      let receiveJournalId: number | null = null;
      if (totalInboundInventoryValue.gt(0) && vehicle.ownershipType === 'OWNED') {
        const invAccount = getInventoryAccountForCondition(vehicle.condition);
        const lines: JournalLineInput[] = [
          {
            accountCode: invAccount,
            debit: totalInboundInventoryValue,
            vehicleId: vehicle.id,
            description: `استلام مخزون سيارة ${vehicle.vin} في ${transfer.toBranch.nameAr}`,
          },
        ];

        if (bookValue.gt(0)) {
          lines.push({
            accountCode: Acc.VehiclesInTransit,
            credit: bookValue,
            vehicleId: vehicle.id,
            description: `إقفال حساب سيارات في الطريق - ${vehicle.vin}`,
          });
        }

        if (transportCost.gt(0)) {
          lines.push({
            accountCode: transportCreditAccount,
            credit: transportCost,
            vehicleId: vehicle.id,
            description: `رسملة تكلفة السطحة والنقل للفرع المستلم - ${vehicle.vin}`,
          });
        }

        const journal = await postJournalEntry(tx, {
          branchId: params.toBranchId,
          sourceType: 'TRANSFER_IN',
          sourceId: transfer.id,
          reference: transfer.transferNumber,
          description: `استلام تحويل سيارة ${vehicle.vin} في ${transfer.toBranch.nameAr}`,
          lines,
          createdById: params.userId,
        });
        receiveJournalId = journal.id;
      }

      // Capitalize transportCost onto capitalizedExpenses ONLY (preserving originalPurchasePrice!)
      const newCapitalizedExpenses = roundMoney(
        toDec(vehicle.capitalizedExpenses).plus(transportCost)
      );

      if (transportCost.gt(0)) {
        await tx.vehicleExpense.create({
          data: {
            branchId: params.toBranchId,
            vehicleId: vehicle.id,
            category: 'TRANSPORT',
            description: `تكلفة سطحة ونقل (تحويل ${transfer.transferNumber})`,
            amount: toPrismaDecimal(transportCost),
            vatAmount: toPrismaDecimal(0),
            isCapitalized: true,
            cashAccountId: params.cashAccountId ?? null,
            journalEntryId: receiveJournalId,
            createdById: params.userId,
          },
        });
      }

      await tx.vehicle.update({
        where: { id: vehicle.id },
        data: {
          branchId: params.toBranchId,
          status: 'AVAILABLE',
          capitalizedExpenses: toPrismaDecimal(newCapitalizedExpenses),
        },
      });

      const updatedTransfer = await tx.branchTransfer.update({
        where: { id: transfer.id },
        data: {
          status: 'RECEIVED',
          transportCost: toPrismaDecimal(transportCost),
          notes: params.notes ? `${transfer.notes ? transfer.notes + ' | ' : ''}${params.notes}` : transfer.notes,
          receivedBy: params.userId,
          receivedAt: new Date(),
          receiveJournalId,
        },
        include: {
          vehicle: true,
          fromBranch: true,
          toBranch: true,
        },
      });

      await logAudit(tx, {
        userId: params.userId,
        branchId: params.toBranchId,
        action: 'TRANSFER_RECEIVE',
        entity: 'BranchTransfer',
        entityId: transfer.id,
        before: { branchId: transfer.fromBranchId, status: 'IN_TRANSIT' },
        after: {
          branchId: params.toBranchId,
          status: 'RECEIVED',
          transportCost: transportCost.toFixed(2),
        },
        ipAddress: params.ipAddress,
      });

      return updatedTransfer;
    });
  },

  async cancelTransfer(params: {
    transferId: number;
    allowedBranchIds: number[];
    reason: string;
    userId: number;
    ipAddress?: string | null;
  }) {
    return prisma.$transaction(async (tx) => {
      const transfer = await tx.branchTransfer.findUnique({
        where: { id: params.transferId },
        include: { vehicle: true },
      });
      if (!transfer) throw new Error('طلب التحويل غير موجود.');
      if (!params.allowedBranchIds.includes(transfer.fromBranchId)) {
        throw new Error('غير مصرح بإلغاء تحويل صادر من فرع آخر.');
      }
      if (transfer.status !== 'IN_TRANSIT') {
        throw new Error('يمكن إلغاء التحويلات التي في الطريق فقط.');
      }

      if (transfer.dispatchJournalId) {
        await reverseJournalEntry(tx, {
          journalEntryId: transfer.dispatchJournalId,
          reason: `إلغاء التحويل ${transfer.transferNumber}: ${params.reason}`,
          createdById: params.userId,
        });
      }

      await tx.vehicle.update({
        where: { id: transfer.vehicleId },
        data: { status: 'AVAILABLE' },
      });

      const updated = await tx.branchTransfer.update({
        where: { id: transfer.id },
        data: {
          status: 'CANCELLED',
          notes: `${transfer.notes ? transfer.notes + ' | ' : ''}إلغاء: ${params.reason}`,
        },
      });

      await logAudit(tx, {
        userId: params.userId,
        branchId: transfer.fromBranchId,
        action: 'TRANSFER_CANCEL',
        entity: 'BranchTransfer',
        entityId: transfer.id,
        before: { status: 'IN_TRANSIT' },
        after: { status: 'CANCELLED', reason: params.reason },
        ipAddress: params.ipAddress,
      });

      return updated;
    });
  },
};
