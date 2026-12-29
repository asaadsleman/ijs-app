import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { type Subject } from '../students/labels'

export type NoteSlot = {
  studentId: string
  firstName: string
  lastName: string
  subject: Subject
  note: {
    id: string
    body: string
    authorId: string | null
    updatedAt: string
  } | null
}

export async function getNoteSlotsForCamp(campId: string): Promise<NoteSlot[]> {
  const supabase = await createClient()

  const { data: camp } = await supabase
    .from('camps')
    .select('id, camp_type, subject, cluster, cohort_year')
    .eq('id', campId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!camp) return []

  // Active students in this cohort (RLS filters by instructor subject automatically)
  const { data: students } = await supabase
    .from('students')
    .select('id, first_name, last_name, subject_a, subject_b')
    .eq('cohort_year', camp.cohort_year)
    .eq('is_active', true)
    .is('deleted_at', null)
  if (!students) return []

  // Existing notes for this camp (RLS also filters by subject)
  const { data: notes } = await supabase
    .from('student_notes')
    .select('id, student_id, subject, body, author_id, updated_at')
    .eq('camp_id', campId)
    .is('deleted_at', null)

  const noteByKey = new Map<string, (typeof notes extends (infer T)[] | null ? T : never)>()
  for (const n of notes ?? []) noteByKey.set(`${n.student_id}:${n.subject}`, n)

  const slots: NoteSlot[] = []
  for (const s of students) {
    const subjects: Subject[] = []
    switch (camp.camp_type) {
      case 'split':
        if (s.subject_a === camp.subject || s.subject_b === camp.subject) {
          subjects.push(camp.subject as Subject)
        }
        break
      case 'study_day':
        if (camp.cluster === 'a') subjects.push(s.subject_a as Subject)
        else if (camp.cluster === 'b') subjects.push(s.subject_b as Subject)
        break
      case 'regular':
      case 'closing':
        subjects.push(s.subject_a as Subject, s.subject_b as Subject)
        break
    }

    for (const subject of subjects) {
      const existing = noteByKey.get(`${s.id}:${subject}`)
      slots.push({
        studentId: s.id,
        firstName: s.first_name,
        lastName: s.last_name,
        subject,
        note: existing
          ? {
              id: existing.id,
              body: existing.body,
              authorId: existing.author_id,
              updatedAt: existing.updated_at,
            }
          : null,
      })
    }
  }

  // Instructor filter: drop slots whose subject the viewer doesn't teach.
  // (Study-day with cluster = student's non-instructor subject is the main case this catches.)
  const staff = await getCurrentStaff()
  const filtered =
    staff && !staff.isAdmin && staff.instructorSubject
      ? slots.filter((s) => s.subject === staff.instructorSubject)
      : slots

  return filtered.sort(
    (a, b) =>
      a.lastName.localeCompare(b.lastName, 'he') ||
      a.firstName.localeCompare(b.firstName, 'he'),
  )
}

export type StudentNoteHistory = {
  id: string
  campId: string
  campName: string
  campStartDate: string
  subject: Subject
  body: string
  authorName: string | null
  updatedAt: string
}

export async function getNotesForStudent(
  studentId: string,
): Promise<StudentNoteHistory[]> {
  const supabase = await createClient()
  const { data } = await supabase
    .from('student_notes')
    .select(
      `
      id, subject, body, updated_at,
      camp:camp_id ( id, name, start_date ),
      author:author_id ( full_name )
    `,
    )
    .eq('student_id', studentId)
    .is('deleted_at', null)

  if (!data) return []

  return (data as any[])
    .map((row) => ({
      id: row.id,
      campId: row.camp?.id ?? '',
      campName: row.camp?.name ?? '',
      campStartDate: row.camp?.start_date ?? '',
      subject: row.subject as Subject,
      body: row.body,
      authorName: row.author?.full_name ?? null,
      updatedAt: row.updated_at,
    }))
    .sort((a, b) => b.campStartDate.localeCompare(a.campStartDate))
}