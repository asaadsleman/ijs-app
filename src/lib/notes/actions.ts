'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'

const SUBJECTS = ['chemistry', 'math', 'physics', 'cs'] as const

const UpsertSchema = z.object({
  studentId: z.string().uuid(),
  campId: z.string().uuid(),
  subject: z.enum(SUBJECTS),
  body: z.string().trim().min(1).max(10_000),
})

export async function upsertNote(input: z.infer<typeof UpsertSchema>) {
  const parsed = UpsertSchema.parse(input)
  const staff = await getCurrentStaff()
  if (!staff) throw new Error('לא מחובר')

  const supabase = await createClient()

  const { data: existing } = await supabase
    .from('student_notes')
    .select('id, author_id')
    .eq('student_id', parsed.studentId)
    .eq('camp_id', parsed.campId)
    .eq('subject', parsed.subject)
    .is('deleted_at', null)
    .maybeSingle()

  if (existing) {
    if (!staff.isAdmin && existing.author_id !== staff.id) {
      throw new Error('אין הרשאה לערוך הערה זו')
    }
    const { error } = await supabase
      .from('student_notes')
      .update({ body: parsed.body, updated_by: staff.id })
      .eq('id', existing.id)
    if (error) throw error
  } else {
    const { error } = await supabase.from('student_notes').insert({
      student_id: parsed.studentId,
      camp_id: parsed.campId,
      subject: parsed.subject,
      body: parsed.body,
      author_id: staff.id,
      created_by: staff.id,
      updated_by: staff.id,
    })
    if (error) throw error
  }

  revalidatePath(`/camps/${parsed.campId}`)
  revalidatePath(`/students/${parsed.studentId}`)
}

const DeleteSchema = z.object({ noteId: z.string().uuid() })

export async function softDeleteNote(input: z.infer<typeof DeleteSchema>) {
  const parsed = DeleteSchema.parse(input)
  const staff = await getCurrentStaff()
  if (!staff) throw new Error('לא מחובר')

  const supabase = await createClient()

  const { data: note } = await supabase
    .from('student_notes')
    .select('id, author_id, camp_id, student_id')
    .eq('id', parsed.noteId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!note) throw new Error('הערה לא נמצאה')
  if (!staff.isAdmin && note.author_id !== staff.id) {
    throw new Error('אין הרשאה למחוק הערה זו')
  }

  const { error } = await supabase
    .from('student_notes')
    .update({ deleted_at: new Date().toISOString(), updated_by: staff.id })
    .eq('id', parsed.noteId)
  if (error) throw error

  revalidatePath(`/camps/${note.camp_id}`)
  revalidatePath(`/students/${note.student_id}`)
}