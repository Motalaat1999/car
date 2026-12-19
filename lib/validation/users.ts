import { z } from 'zod';

export const userRoleSchema = z.enum([
  'SUPER_ADMIN',
  'BRANCH_MANAGER',
  'ACCOUNTANT',
  'SALES_REP',
]);

export const strongPasswordSchema = z
  .string()
  .min(8, 'كلمة المرور يجب أن لا تقل عن 8 أحرف.')
  .regex(/[A-Z]/, 'كلمة المرور يجب أن تحتوي على حرف كبير (A-Z) على الأقل.')
  .regex(/[a-z]/, 'كلمة المرور يجب أن تحتوي على حرف صغير (a-z) على الأقل.')
  .regex(/[0-9]/, 'كلمة المرور يجب أن تحتوي على رقم (0-9) على الأقل.');

export const branchAccessInputSchema = z.object({
  branchId: z.coerce.number().int().positive('معرف الفرع غير صالح.'),
  role: userRoleSchema,
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2, 'الاسم مطلوب (حرفان على الأقل).').max(120),
  email: z.string().trim().toLowerCase().email('البريد الإلكتروني غير صالح.'),
  password: strongPasswordSchema,
  phone: z.string().trim().max(30).optional().nullable(),
  accesses: z
    .array(branchAccessInputSchema)
    .min(1, 'يجب تحديد صلاحية فرع واحد على الأقل.'),
});

export const updateUserSchema = z.object({
  id: z.coerce.number().int().positive('معرف المستخدم مطلوب.'),
  name: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  isActive: z.boolean().optional(),
  password: strongPasswordSchema.optional(),
  accesses: z.array(branchAccessInputSchema).optional(),
});

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
