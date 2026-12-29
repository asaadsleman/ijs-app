'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import {
  HoursEntrySchema,
  UpdateHoursEntrySchema,
  CampDaysSchema,
  CreateExportSchema,
  datesInRange,
  type HoursActionResult,
  type HoursEntryInput,
  type UpdateHoursEntryInput,
  type CreateExportInput,
} from './schema'

function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? 'נתונים לא תקינים'
}

function linkColumns(link: string) {
  if (link.startsWith('camp:')) return { camp_id: link.slice(5), task_id: null, homework_id: null }
  if (link.startsWith('task:')) return { camp_id: null, task_id: link.slice(5), homework_id: null }
  if (link.startsWith('homework:')) return { camp_id: null, task_id: null, homework_id: link.slice(9) }
  return { camp_id: null, task_id: null, homework_id: null }
}

// Everyone — admins included — only writes their own hours and camp days.
// Admins can view and export other people's, not change them.

export async function createHoursEntry(input: HoursEntryInput): Promise<HoursActionResult> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return { ok: false, error: 'לא מחובר' }
  const parsed = HoursEntrySchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { error } = await supabase.from('hours_entries').insert({
    staff_id: me.id,
    entry_date: v.entryDate,
    duration_hours: v.durationHours,
    description: v.description,
    ...linkColumns(v.link),
    created_by: me.id,
    updated_by: me.id,
  })
  if (error) return { ok: false, error: error.message }
  revalidatePath('/hours')
  return { ok: true }
}

export async function updateHoursEntry(input: UpdateHoursEntryInput): Promise<HoursActionResult> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return { ok: false, error: 'לא מחובר' }
  const parsed = UpdateHoursEntrySchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('hours_entries')
    .update({
      entry_date: v.entryDate,
      duration_hours: v.durationHours,
      description: v.description,
      ...linkColumns(v.link),
      updated_by: me.id,
    })
    .eq('id', v.id)
    .eq('staff_id', me.id)
    .is('deleted_at', null)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'הרשומה לא נמצאה' }
  revalidatePath('/hours')
  return { ok: true }
}

export async function deleteHoursEntry(input: { id: string }): Promise<HoursActionResult> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return { ok: false, error: 'לא מחובר' }
  const parsed = z.object({ id: z.uuid() }).safeParse(input)
  if (!parsed.success) return { ok: false, error: 'נתונים לא תקינים' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('hours_entries')
    .update({ deleted_at: new Date().toISOString(), updated_by: me.id })
    .eq('id', parsed.data.id)
    .eq('staff_id', me.id)
    .is('deleted_at', null)
    .select('id')
  if (error) return { ok: false, error: error.message }
  if (!data || data.length === 0) return { ok: false, error: 'הרשומה לא נמצאה' }
  revalidatePath('/hours')
  return { ok: true }
}

/**
 * Replace the set of days I attended one camp. Dates must fall inside the
 * camp's date range (DECISIONS §8.7 — app-layer check, not a trigger).
 */
export async function setCampDays(input: { campId: string; dates: string[] }): Promise<HoursActionResult> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return { ok: false, error: 'לא מחובר' }
  const parsed = CampDaysSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { data: camp } = await supabase
    .from('camps')
    .select('id, start_date, end_date')
    .eq('id', v.campId)
    .is('deleted_at', null)
    .maybeSingle()
  if (!camp) return { ok: false, error: 'המחנה לא נמצא' }

  const allowed = new Set(datesInRange(camp.start_date, camp.end_date))
  const wanted = new Set(v.dates)
  for (const d of wanted) {
    if (!allowed.has(d)) return { ok: false, error: 'תאריך מחוץ לטווח המחנה' }
  }

  const { data: existing, error: exErr } = await supabase
    .from('camp_attendance_days')
    .select('id, attendance_date')
    .eq('staff_id', me.id)
    .eq('camp_id', v.campId)
    .is('deleted_at', null)
  if (exErr) return { ok: false, error: exErr.message }

  const have = new Map((existing ?? []).map((r: { id: string; attendance_date: string }) => [r.attendance_date, r.id]))
  const toAdd = [...wanted].filter((d) => !have.has(d))
  const toRemove = [...have.entries()].filter(([d]) => !wanted.has(d)).map(([, id]) => id)

  if (toRemove.length > 0) {
    const { error } = await supabase
      .from('camp_attendance_days')
      .update({ deleted_at: new Date().toISOString(), updated_by: me.id })
      .in('id', toRemove)
      .eq('staff_id', me.id)
    if (error) return { ok: false, error: error.message }
  }
  if (toAdd.length > 0) {
    const { error } = await supabase.from('camp_attendance_days').insert(
      toAdd.map((d) => ({
        staff_id: me.id,
        camp_id: v.campId,
        attendance_date: d,
        created_by: me.id,
        updated_by: me.id,
      }))
    )
    if (error) return { ok: false, error: error.message }
  }

  revalidatePath('/hours')
  return { ok: true }
}

/**
 * Log an export in hours_exports and return its id; the browser then
 * downloads /api/hours-exports/<id>, which builds the XLSX.
 * Instructors export their own hours; admins can export anyone's.
 */
export async function createHoursExport(
  input: CreateExportInput
): Promise<HoursActionResult<{ id: string }>> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return { ok: false, error: 'לא מחובר' }
  const parsed = CreateExportSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data
  if (v.staffId !== me.id && !me.isAdmin) return { ok: false, error: 'אין הרשאה' }

  const supabase = await createClient()
  const [entriesRes, daysRes, staffRes] = await Promise.all([
    supabase
      .from('hours_entries')
      .select('duration_hours')
      .eq('staff_id', v.staffId)
      .is('deleted_at', null)
      .gte('entry_date', v.start)
      .lte('entry_date', v.end),
    supabase
      .from('camp_attendance_days')
      .select('id', { count: 'exact', head: true })
      .eq('staff_id', v.staffId)
      .is('deleted_at', null)
      .gte('attendance_date', v.start)
      .lte('attendance_date', v.end),
    supabase.from('staff').select('full_name').eq('id', v.staffId).maybeSingle(),
  ])
  if (entriesRes.error) return { ok: false, error: entriesRes.error.message }
  if (daysRes.error) return { ok: false, error: daysRes.error.message }
  if (!staffRes.data) return { ok: false, error: 'איש הצוות לא נמצא' }

  const totalHours = (entriesRes.data ?? []).reduce(
    (sum: number, r: { duration_hours: number | string }) => sum + Number(r.duration_hours),
    0
  )

  const { data, error } = await supabase
    .from('hours_exports')
    .insert({
      staff_id: v.staffId,
      exported_by: me.id,
      title: v.title,
      date_range_start: v.start,
      date_range_end: v.end,
      total_hours: Math.round(totalHours * 100) / 100,
      total_camp_days: daysRes.count ?? 0,
      file_name: exportFileName(staffRes.data.full_name, v.start, v.end),
    })
    .select('id')
    .single()
  if (error || !data) return { ok: false, error: error?.message ?? 'שמירת הדוח נכשלה' }

  revalidatePath('/hours/export')
  return { ok: true, id: data.id }
}

function exportFileName(fullName: string, start: string, end: string): string {
  const safe = fullName.replace(/[\\/:*?"<>|\x00-\x1f]/g, '').replace(/\s+/g, '-')
  return `hours-${safe}-${start}-to-${end}.xlsx`
}