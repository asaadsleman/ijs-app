'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { israelDateAtHour } from '@/lib/tasks/labels'
import {
  CreateHomeworkSchema,
  UpdateHomeworkSchema,
  SubmissionSchema,
  SubjectChangeSchema,
  type CreateHomeworkInput,
  type UpdateHomeworkInput,
  type SubmissionInput,
  type SubjectChangeInput,
  type HomeworkActionResult,
} from './schema'

function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? 'נתונים לא תקינים'
}

async function requireStaff() {
  const me = await getCurrentStaff()
  return me && me.isActive ? me : null
}

// Instructors: own subject only (RLS enforces it too). Admins: any subject.
export async function createHomework(
  input: CreateHomeworkInput
): Promise<HomeworkActionResult<{ id: string; rows: number }>> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = CreateHomeworkSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data
  if (!me.isAdmin && v.subject !== me.instructorSubject) {
    return { ok: false, error: 'ניתן ליצור שיעורי בית רק במקצוע שלך' }
  }

  const supabase = await createClient()
  // Homework + one submission row per eligible student, in one transaction (DECISIONS §8.6).
  const { data: id, error } = await supabase.rpc('create_homework', {
    p_name: v.name,
    p_subject: v.subject,
    p_camp_id: v.campId,
    p_assigned_at: v.assignedAt,
    p_due_at: v.dueAt,
    p_grading_scheme: v.gradingScheme.trim() || null,
  })
  if (error || !id) return { ok: false, error: error?.message ?? 'יצירת שיעורי הבית נכשלה' }

  const { count } = await supabase
    .from('homework_submissions')
    .select('id', { count: 'exact', head: true })
    .eq('homework_id', id as string)
    .is('deleted_at', null)

  revalidatePath('/homework')
  return { ok: true, id: id as string, rows: count ?? 0 }
}

export async function updateHomework(input: UpdateHomeworkInput): Promise<HomeworkActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = UpdateHomeworkSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('homeworks')
    .update({
      name: v.name,
      camp_id: v.campId,
      assigned_at: v.assignedAt,
      due_at: v.dueAt,
      grading_scheme: v.gradingScheme.trim() || null,
      updated_by: me.id,
    })
    .eq('id', v.id)
    .is('deleted_at', null)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'אין הרשאה או ששיעורי הבית לא נמצאו' }

  revalidatePath('/homework')
  revalidatePath(`/homework/${v.id}`)
  return { ok: true }
}

export async function deleteHomework(input: { id: string }): Promise<HomeworkActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = z.object({ id: z.uuid() }).safeParse(input)
  if (!parsed.success) return { ok: false, error: 'נתונים לא תקינים' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('homeworks')
    .update({ deleted_at: new Date().toISOString(), updated_by: me.id })
    .eq('id', parsed.data.id)
    .is('deleted_at', null)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'אין הרשאה או ששיעורי הבית לא נמצאו' }

  revalidatePath('/homework')
  return { ok: true }
}

// One grading row. Submission date is stored as 12:00 Israel time that day.
export async function updateSubmission(input: SubmissionInput): Promise<HomeworkActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = SubmissionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data
  if (v.submitted && !v.submittedDate) return { ok: false, error: 'יש לבחור תאריך הגשה' }

  const submittedAt = v.submitted && v.submittedDate ? israelDateAtHour(v.submittedDate, 12) : null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('homework_submissions')
    .update({
      submitted_at: submittedAt,
      grade_display: v.grade || null,
      grading_notes: v.notes || null,
      graded_by: v.grade ? me.id : null,
      updated_by: me.id,
    })
    .eq('id', v.id)
    .is('deleted_at', null)
    .select('homework_id, student_id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'אין הרשאה או שהרשומה לא נמצאה' }

  const row = data[0] as { homework_id: string; student_id: string }
  revalidatePath(`/homework/${row.homework_id}`)
  revalidatePath(`/students/${row.student_id}`)
  return { ok: true }
}

// Admin only (RLS on students enforces it too).
export async function changeStudentSubjects(
  input: SubjectChangeInput
): Promise<HomeworkActionResult<{ backfilled: number }>> {
  const me = await requireStaff()
  if (!me?.isAdmin) return { ok: false, error: 'אין הרשאה' }
  const parsed = SubjectChangeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase.rpc('set_student_subjects', {
    p_student_id: v.studentId,
    p_subject_a: v.subjectA,
    p_subject_b: v.subjectB,
  })
  if (error) return { ok: false, error: error.message }

  revalidatePath('/students')
  revalidatePath(`/students/${v.studentId}`)
  revalidatePath('/homework')
  return { ok: true, backfilled: Number(data ?? 0) }
}