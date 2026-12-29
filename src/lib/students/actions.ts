'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'

const SetActiveSchema = z.object({
  studentId: z.uuid(),
  isActive: z.boolean(),
})

export type StudentActionResult = { ok: true } | { ok: false; error: string }

// Admin-only. Deactivation is soft (is_active = false, DECISIONS §7); the
// student's notes and history stay in place. Reactivation undoes a mistake.
export async function setStudentActive(
  input: z.infer<typeof SetActiveSchema>
): Promise<StudentActionResult> {
  const parsed = SetActiveSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'נתונים לא תקינים' }

  const me = await getCurrentStaff()
  if (!me || !me.isActive || !me.isAdmin) return { ok: false, error: 'אין הרשאה' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('students')
    .update({ is_active: parsed.data.isActive, updated_by: me.id })
    .eq('id', parsed.data.studentId)
    .is('deleted_at', null)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'התלמיד/ה לא נמצא/ה' }

  revalidatePath('/students')
  revalidatePath(`/students/${parsed.data.studentId}`)
  return { ok: true }
}