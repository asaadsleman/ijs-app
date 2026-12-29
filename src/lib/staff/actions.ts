'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import {
  CreateStaffSchema,
  UpdateStaffSchema,
  type ActionResult,
  type CreateStaffInput,
  type UpdateStaffInput,
} from './schema'

async function requireAdmin() {
  const me = await getCurrentStaff()
  if (!me || !me.isActive || !me.isAdmin) return null
  return me
}

// Adds a staff member without sending any email: the auth user is created
// already confirmed, the auth trigger provisions the staff row, and we then
// set the role fields. The admin passes the temporary password on; the
// proxy forces a change on first sign-in.
export async function createStaff(input: CreateStaffInput): Promise<ActionResult> {
  const me = await requireAdmin()
  if (!me) return { ok: false, error: 'אין הרשאה' }

  const parsed = CreateStaffSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'נתונים לא תקינים' }
  }
  const v = parsed.data

  const admin = createAdminClient()
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: v.loginEmail,
    password: v.tempPassword,
    email_confirm: true,
    user_metadata: { full_name: v.fullName },
    app_metadata: { must_change_password: true },
  })
  if (createError || !created.user) {
    const msg = createError?.message ?? ''
    if (/already|exists|registered/i.test(msg)) {
      return { ok: false, error: 'כבר קיים משתמש עם כתובת המייל הזו' }
    }
    return { ok: false, error: `יצירת המשתמש נכשלה: ${msg}` }
  }

  const { error: updateError } = await admin
    .from('staff')
    .update({
      full_name: v.fullName,
      google_email: v.googleEmail,
      is_admin: v.isAdmin,
      instructor_subject: v.instructorSubject,
      is_active: v.isActive,
    })
    .eq('id', created.user.id)

  if (updateError) {
    // Roll back so a half-created user can't sign in with no role.
    await admin.auth.admin.deleteUser(created.user.id)
    return { ok: false, error: `שמירת פרטי איש הצוות נכשלה: ${updateError.message}` }
  }

  revalidatePath('/admin/staff')
  return { ok: true }
}

export async function updateStaff(input: UpdateStaffInput): Promise<ActionResult> {
  const me = await requireAdmin()
  if (!me) return { ok: false, error: 'אין הרשאה' }

  const parsed = UpdateStaffSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'נתונים לא תקינים' }
  }
  const v = parsed.data

  // Lock-out protection: an admin can't remove their own admin rights or
  // deactivate themselves.
  if (v.id === me.id && (!v.isAdmin || !v.isActive)) {
    return { ok: false, error: 'לא ניתן להסיר הרשאת מנהל או להשבית את המשתמש שלך' }
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('staff')
    .update({
      full_name: v.fullName,
      google_email: v.googleEmail,
      is_admin: v.isAdmin,
      instructor_subject: v.instructorSubject,
      is_active: v.isActive,
    })
    .eq('id', v.id)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'איש הצוות לא נמצא' }

  if (v.tempPassword !== '') {
    const admin = createAdminClient()
    const { error: pwError } = await admin.auth.admin.updateUserById(v.id, {
      password: v.tempPassword,
      app_metadata: { must_change_password: true },
    })
    if (pwError) {
      return { ok: false, error: `הפרטים נשמרו, אך איפוס הסיסמה נכשל: ${pwError.message}` }
    }
  }

  revalidatePath('/admin/staff')
  revalidatePath(`/admin/staff/${v.id}`)
  return { ok: true }
}