import { z } from 'zod';

export const b2bTaxIdSchema = z
  .string()
  .trim()
  .regex(/^\d{15}$/, 'الرقم الضريبي للعميل (B2B) يجب أن يتكون من 15 رقماً.');

export const createSaleInvoiceSchema = z
  .object({
    branchId: z.coerce.number().int().positive().optional(),
    invoiceType: z
      .enum(['SALE_CASH', 'SALE_CREDIT', 'SALE_FINANCE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'PURCHASE'])
      .optional(),
    vehicleId: z.coerce.number().int().positive('معرف السيارة مطلوب.'),
    customerId: z.coerce.number().int().positive().optional().nullable(),
    customerName: z.string().trim().min(1).max(160).optional(),
    customerTaxId: z.string().trim().optional().nullable(),
    customerPhone: z.string().trim().max(30).optional().nullable(),
    customerAddress: z.string().trim().max(255).optional().nullable(),
    salesRepId: z.coerce.number().int().positive().optional().nullable(),
    salePrice: z.coerce.number().positive('سعر البيع يجب أن يكون أكبر من صفر.'),
    vatScheme: z.enum(['STANDARD', 'PROFIT_MARGIN', 'ZERO', 'EXEMPT']).optional().default('STANDARD'),
    vatRate: z.union([z.string(), z.number()]).optional(),
    paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'CREDIT', 'FINANCING']).optional().default('CASH'),
    cashAccountId: z.coerce.number().int().positive().optional().nullable(),
    applyDepositId: z.coerce.number().int().positive().optional().nullable(),
    bankApprovalId: z.coerce.number().int().positive().optional().nullable(),
    tradeInAppraisalId: z.coerce.number().int().positive().optional().nullable(),
    addOns: z
      .array(
        z.object({
          productId: z.coerce.number().int().positive(),
          price: z.coerce.number().min(0).optional(),
        })
      )
      .optional(),
    commissionRate: z.union([z.string(), z.number()]).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.customerTaxId && data.customerTaxId.length > 0 && !/^\d{15}$/.test(data.customerTaxId)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customerTaxId'],
        message: 'الرقم الضريبي للعميل (B2B) يجب أن يتكون من 15 رقماً.',
      });
    }
  });

export const createAdjustmentNoteSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  invoiceType: z.enum(['CREDIT_NOTE', 'DEBIT_NOTE']),
  originalInvoiceId: z.coerce.number().int().positive('معرف الفاتورة الأصلية مطلوب.'),
  reason: z.string().trim().min(2).max(500).optional().default('إشعار تسوية ضريبي'),
  amount: z.coerce.number().positive('مبلغ الإشعار يجب أن يكون أكبر من صفر.'),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
});

export type CreateSaleInvoiceInput = z.infer<typeof createSaleInvoiceSchema>;
export type CreateAdjustmentNoteInput = z.infer<typeof createAdjustmentNoteSchema>;
