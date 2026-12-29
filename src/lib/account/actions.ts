'use server'

import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { PasswordSchema } from '@/lib/staff/schema'

const ChangePasswordSchema = z
  .object({
    password: PasswordSchema,
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: 'הסיסמאות אינן תואמות',
    path: ['confirm'],
  })

export type ChangePasswordResult = { ok: true } | { ok: false; error: string }

// Any signed-in user changes their own password. Also clears the
// must_change_password flag an admin sets with a temporary password
// (app_metadata is only writable with the secret key, so users can't clear
// it without actually changing the password here).
export async function changeOwnPassword(
  input: z.infer<typeof ChangePasswordSchema>
): Promise<ChangePasswordResult> {
  const parsed = ChangePasswordSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'נתונים לא תקינים' }
  }

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return { ok: false, error: 'לא מחובר' }

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    if (error.code === 'same_password') {
      return { ok: false, error: 'יש לבחור סיסמה שונה מהנוכחית' }
    }
    if (error.code === 'reauthentication_needed') {
      return { ok: false, error: 'יש להתנתק, להתחבר מחדש ולנסות שוב' }
    }
    if (error.code === 'weak_password') {
      return { ok: false, error: 'הסיסמה חלשה מדי' }
    }
    return { ok: false, error: error.message }
  }

  if (user.app_metadata?.must_change_password) {
    const admin = createAdminClient()
    const { error: flagError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: { must_change_password: false },
    })
    if (flagError) return { ok: false, error: flagError.message }
  }

  return { ok: true }
}