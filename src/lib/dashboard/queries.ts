import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { todayInIsrael, type Camp } from '@/lib/camps/queries'
import { getNoteSlotsForCamp } from '@/lib/notes/queries'
import type { Subject } from '@/lib/students/labels'
import { getMyTaskOverview, type TaskSummary } from '@/lib/tasks/queries'

const CAMP_COLUMNS =
  'id, camp_code, name, camp_type, subject, cluster, start_date, end_date, location, cohort_year, drive_folder_id'

export type DashboardData = {
  firstName: string
  isAdmin: boolean
  instructorSubject: Subject | null
  cohortYear: number | null
  today: string // YYYY-MM-DD, Asia/Jerusalem
  nextCamp: Camp | null // ongoing or next upcoming camp
  lastCamp: { camp: Camp; toWrite: number; total: number } | null
  students: { total: number; bySubject: Record<Subject, number> } | null
  staffWithoutRole: number | null // admins only
  myTasks: TaskSummary[] // open tasks assigned to me, by due date
  reminders: TaskSummary[] // open tasks (mine or created by me) whose reminder has passed
}

// Days from `from` to `to` (both YYYY-MM-DD). Date-only, so no DST issues.
export function daysBetween(from: string, to: string): number {
  const a = Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))
  const b = Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10))
  return Math.round((b - a) / 86_400_000)
}

export async function getDashboardData(): Promise<DashboardData | null> {
  const me = await getCurrentStaff()
  if (!me) return null

  const supabase = await createClient()
  const today = todayInIsrael()
  const cohortYear = await getCurrentCohortYear()
  const firstName = me.fullName.trim().split(/\s+/)[0] ?? me.fullName

  const base: DashboardData = {
    firstName,
    isAdmin: me.isAdmin,
    instructorSubject: me.instructorSubject,
    cohortYear,
    today,
    nextCamp: null,
    lastCamp: null,
    students: null,
    staffWithoutRole: null,
    myTasks: [],
    reminders: [],
  }

  // Tasks don't depend on the cohort.
  const taskOverview = await getMyTaskOverview(me.id)
  base.myTasks = taskOverview.open
  base.reminders = taskOverview.reminders

  if (cohortYear == null) return base

  const [nextRes, lastRes, studentsRes, staffRes] = await Promise.all([
    // Next camp: the one in progress, or the next to start.
    supabase
      .from('camps')
      .select(CAMP_COLUMNS)
      .is('deleted_at', null)
      .eq('cohort_year', cohortYear)
      .gte('end_date', today)
      .order('start_date', { ascending: true })
      .limit(1)
      .maybeSingle(),
    // Last camp that has already ended (notes are written after a camp).
    supabase
      .from('camps')
      .select(CAMP_COLUMNS)
      .is('deleted_at', null)
      .eq('cohort_year', cohortYear)
      .lt('end_date', today)
      .order('end_date', { ascending: false })
      .limit(1)
      .maybeSingle(),
    // Active students — RLS already limits instructors to their subject.
    supabase
      .from('students')
      .select('subject_a, subject_b')
      .eq('cohort_year', cohortYear)
      .eq('is_active', true)
      .is('deleted_at', null),
    me.isAdmin
      ? supabase
          .from('staff')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true)
          .eq('is_admin', false)
          .is('instructor_subject', null)
      : Promise.resolve(null),
  ])

  base.nextCamp = (nextRes.data as Camp | null) ?? null

  const last = (lastRes.data as Camp | null) ?? null
  if (last) {
    // Same slot model as the camp page (DECISIONS §8.4), already filtered
    // to the viewer's subject for instructors.
    const slots = await getNoteSlotsForCamp(last.id)
    base.lastCamp = {
      camp: last,
      toWrite: slots.filter((s) => !s.note).length,
      total: slots.length,
    }
  }

  if (studentsRes.data) {
    const bySubject: Record<Subject, number> = { chemistry: 0, math: 0, physics: 0, cs: 0 }
    for (const s of studentsRes.data as { subject_a: Subject; subject_b: Subject }[]) {
      bySubject[s.subject_a] += 1
      bySubject[s.subject_b] += 1
    }
    base.students = { total: studentsRes.data.length, bySubject }
  }

  if (staffRes) base.staffWithoutRole = staffRes.count ?? 0

  return base
}