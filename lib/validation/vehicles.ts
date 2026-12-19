import { z } from 'zod';

const currentMaxYear = new Date().getFullYear() + 2;

export const vinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-HJ-NPR-Z0-9]{17}$/, 'رقم الهيكل (VIN) يجب أن يتكون من 17 خانة أبجدية رقمية صالحة.');

export const createVehicleSchema = z.object({
  branchId: z.coerce.number().int().positive().optional(),
  brandId: z.coerce.number().int().positive().optional().nullable(),
  vin: vinSchema,
  plateNumber: z.string().trim().max(30).optional().nullable(),
  make: z.string().trim().min(1, 'الشركة المصنعة مطلوبة.').max(80),
  model: z.string().trim().min(1, 'الموديل مطلوب.').max(80),
  year: z.coerce
    .number()
    .int()
    .min(1980, 'سنة الصنع يجب أن لا تقل عن 1980.')
    .max(currentMaxYear, `سنة الصنع يجب أن لا تتجاوز ${currentMaxYear}.`),
  color: z.string().trim().max(40).optional().default('أبيض'),
  condition: z.enum(['NEW', 'USED']).optional().default('NEW'),
  ownershipType: z.enum(['OWNED', 'CONSIGNMENT']).optional().default('OWNED'),
  consignorId: z.coerce.number().int().positive().optional().nullable(),
  consignmentFeeType: z.enum(['PERCENTAGE', 'FIXED']).optional().nullable(),
  consignmentFeeValue: z.union([z.string(), z.number()]).optional().nullable(),
  mileage: z.coerce.number().int().min(0, 'المسافة المقطوعة لا يمكن أن تكون سالبة.').optional().default(0),
  originalPurchasePrice: z.coerce
    .number()
    .min(0, 'سعر الشراء الأصلي يجب أن يكون صفراً أو أكبر.')
    .optional(),
  cost: z.coerce.number().min(0, 'التكلفة يجب أن تكون صفراً أو أكبر.').optional(),
  suggestedSalePrice: z.union([z.coerce.number().min(0), z.literal('')]).optional().nullable(),
  supplierId: z.coerce.number().int().positive().optional().nullable(),
  vatRate: z.union([z.string(), z.number()]).optional(),
  vatScheme: z.enum(['STANDARD', 'ZERO', 'EXEMPT']).optional(),
  paymentMethod: z.enum(['CASH', 'BANK_TRANSFER', 'CREDIT']).optional().default('CREDIT'),
  cashAccountId: z.coerce.number().int().positive().optional().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
