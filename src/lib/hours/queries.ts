import { createClient } from '@/lib/supabase/server'

export type HoursEntry = {
  id: string
  entry_date: string
  duration_hours: number
  description: string
  camp: { id: string; name: string } | null
  task: { id: string; title: string } | null
  homework: { id: string; name: string } | null
}

export type CampDay = {
  id: string
  attendance_date: string
  notes: string | null
  camp: { id: string; name: string }
}

export type HoursExportRow = {
  id: string
  staff_id: string
  title: string
  date_range_start: string
  date_range_end: string
  total_hours: number
  total_camp_days: number
  exported_at: string
  file_name: string
  staff: { full_name: string } | null
  exporter: { full_name: string } | null
}

// RLS: staff see their own rows; admins see everyone's (DECISIONS §9).
export async function listHoursEntries(opts: {
  staffId: string
  start: string
  end: string
}): Promise<HoursEntry[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('hours_entries')
    .select(
      'id, entry_date, duration_hours, description, camp:camps ( id, name ), task:tasks ( id, title ), homework:homeworks ( id, name )'
    )
    .eq('staff_id', opts.staffId)
    .is('deleted_at', null)
    .gte('entry_date', opts.start)
    .lte('entry_date', opts.end)
    .order('entry_date', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return ((data ?? []) as unknown as HoursEntry[]).map((e) => ({
    ...e,
    duration_hours: Number(e.duration_hours),
  }))
}

export async function listCampDays(opts: {
  staffId: string
  start: string
  end: string
}): Promise<CampDay[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('camp_attendance_days')
    .select('id, attendance_date, notes, camp:camps ( id, name )')
    .eq('staff_id', opts.staffId)
    .is('deleted_at', null)
    .gte('attendance_date', opts.start)
    .lte('attendance_date', opts.end)
    .order('attendance_date', { ascending: true })
  if (error) throw error
  return (data ?? []) as unknown as CampDay[]
}

/** All camp days I've marked, grouped by camp id (for the camp-days editor). */
export async function listMarkedDaysByCamp(staffId: string): Promise<Record<string, string[]>> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('camp_attendance_days')
    .select('camp_id, attendance_date')
    .eq('staff_id', staffId)
    .is('deleted_at', null)
  if (error) throw error
  const out: Record<string, string[]> = {}
  for (const r of (data ?? []) as { camp_id: string; attendance_date: string }[]) {
    ;(out[r.camp_id] ??= []).push(r.attendance_date)
  }
  return out
}

export async function listHoursExports(opts: { staffId?: string }): Promise<HoursExportRow[]> {
  const supabase = await createClient()
  let query = supabase
    .from('hours_exports')
    .select(
      `id, staff_id, title, date_range_start, date_range_end, total_hours, total_camp_days,
       exported_at, file_name,
       staff:staff!hours_exports_staff_id_fkey ( full_name ),
       exporter:staff!hours_exports_exported_by_fkey ( full_name )`
    )
    .order('exported_at', { ascending: false })
    .limit(100)
  if (opts.staffId) query = query.eq('staff_id', opts.staffId)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []) as unknown as HoursExportRow[]
}

export async function listStaffForHours(): Promise<{ id: string; full_name: string; is_active: boolean }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('staff')
    .select('id, full_name, is_active')
    .order('is_active', { ascending: false })
    .order('full_name', { ascending: true })
  if (error) throw error
  return data ?? []
}