import { z } from 'zod'

export const SUBJECTS = ['chemistry', 'math', 'physics', 'cs'] as const

const optionalEmail = z
  .union([z.literal(''), z.email('כתובת מייל לא תקינה')])
  .transform((v) => (v === '' ? null : v.toLowerCase()))

// Shared by the create and edit forms. "Active staff must have a role" is
// enforced here (app layer) per DECISIONS §8.1 — there is no DB CHECK for it.
export const StaffFieldsSchema = z
  .object({
    fullName: z.string().trim().min(1, 'יש להזין שם').max(200),
    googleEmail: optionalEmail,
    isAdmin: z.boolean(),
    instructorSubject: z.enum(SUBJECTS).nullable(),
    isActive: z.boolean(),
  })
  .refine((v) => !v.isActive || v.isAdmin || v.instructorSubject !== null, {
    message: 'לאיש צוות פעיל חייב להיות תפקיד: מנהל/ת ו/או מקצוע הוראה',
    path: ['instructorSubject'],
  })

// bcrypt (used by Supabase Auth) ignores anything past 72 bytes.
export const PasswordSchema = z
  .string()
  .min(8, 'הסיסמה חייבת להכיל לפחות 8 תווים')
  .max(72, 'הסיסמה ארוכה מדי')

export const CreateStaffSchema = StaffFieldsSchema.and(
  z.object({
    loginEmail: z.email('כתובת מייל לא תקינה').transform((v) => v.toLowerCase()),
    tempPassword: PasswordSchema,
  })
)

export const UpdateStaffSchema = StaffFieldsSchema.and(
  z.object({
    id: z.uuid(),
    // Optional admin reset: '' = leave the password unchanged.
    tempPassword: z.union([z.literal(''), PasswordSchema]),
  })
)

export type StaffFieldsInput = z.input<typeof StaffFieldsSchema>
export type CreateStaffInput = z.input<typeof CreateStaffSchema>
export type UpdateStaffInput = z.input<typeof UpdateStaffSchema>

export type ActionResult = { ok: true } | { ok: false; error: string }