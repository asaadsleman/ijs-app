import { createClient } from '@/lib/supabase/server'
import type { Subject } from '@/lib/students/labels'

export type HomeworkSummary = {
  id: string
  name: string
  subject: Subject
  assigned_at: string
  due_at: string
  camp: { id: string; name: string } | null
  submitted: number
  total: number
}

export type SubmissionRow = {
  id: string
  submitted_at: string | null
  grade_display: string | null
  grading_notes: string | null
  student: { id: string; first_name: string; last_name: string; is_active: boolean }
}

export type HomeworkDetail = Omit<HomeworkSummary, 'submitted' | 'total'> & {
  grading_scheme: string | null
  submissions: SubmissionRow[]
}

export type StudentHomeworkRow = {
  id: string
  submitted_at: string | null
  grade_display: string | null
  homework: { id: string; name: string; subject: Subject; due_at: string }
}

type RawSummary = Omit<HomeworkSummary, 'submitted' | 'total'> & {
  homework_submissions: { submitted_at: string | null; deleted_at: string | null }[]
}

// RLS: instructors see their subject's homework; admins see all.
export async function listHomeworks(opts: { subject?: Subject }): Promise<HomeworkSummary[]> {
  const supabase = await createClient()
  let query = supabase
    .from('homeworks')
    .select(
      'id, name, subject, assigned_at, due_at, camp:camps ( id, name ), homework_submissions ( submitted_at, deleted_at )'
    )
    .is('deleted_at', null)
    .order('due_at', { ascending: false })
  if (opts.subject) query = query.eq('subject', opts.subject)
  const { data, error } = await query
  if (error) throw error
  return ((data ?? []) as unknown as RawSummary[]).map(({ homework_submissions, ...h }) => {
    const active = homework_submissions.filter((s) => s.deleted_at === null)
    return {
      ...h,
      total: active.length,
      submitted: active.filter((s) => s.submitted_at !== null).length,
    }
  })
}

export async function getHomework(id: string): Promise<HomeworkDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('homeworks')
    .select(
      `id, name, subject, assigned_at, due_at, grading_scheme, camp:camps ( id, name ),
       homework_submissions ( id, submitted_at, grade_display, grading_notes, deleted_at,
         student:students ( id, first_name, last_name, is_active ) )`
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const raw = data as unknown as Omit<HomeworkDetail, 'submissions'> & {
    homework_submissions: (Omit<SubmissionRow, 'student'> & {
      deleted_at: string | null
      student: SubmissionRow['student'] | null
    })[]
  }
  const { homework_submissions, ...hw } = raw
  return {
    ...hw,
    submissions: homework_submissions
      .filter((s) => s.deleted_at === null && s.student !== null)
      .map((s) => ({
        id: s.id,
        submitted_at: s.submitted_at,
        grade_display: s.grade_display,
        grading_notes: s.grading_notes,
        student: s.student!,
      }))
      .sort(
        (a, b) =>
          a.student.last_name.localeCompare(b.student.last_name, 'he') ||
          a.student.first_name.localeCompare(b.student.first_name, 'he')
      ),
  }
}

export async function getStudentHomework(studentId: string): Promise<StudentHomeworkRow[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('homework_submissions')
    .select(
      'id, submitted_at, grade_display, homework:homeworks!inner ( id, name, subject, due_at, deleted_at )'
    )
    .eq('student_id', studentId)
    .is('deleted_at', null)
    .is('homework.deleted_at', null)
  if (error) throw error
  return ((data ?? []) as unknown as StudentHomeworkRow[]).sort((a, b) =>
    b.homework.due_at.localeCompare(a.homework.due_at)
  )
}

/** Homework to offer as an hours link: visible, not deleted, due in the last 90 days or later. */
export async function listHomeworksForLinking(): Promise<{ id: string; name: string; subject: Subject }[]> {
  const supabase = await createClient()
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10)
  const { data, error } = await supabase
    .from('homeworks')
    .select('id, name, subject')
    .is('deleted_at', null)
    .gte('due_at', since)
    .order('due_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as { id: string; name: string; subject: Subject }[]
}