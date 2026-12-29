// GET /api/hours-exports/[id] — (re)builds the XLSX for a logged export.
// The file reflects the data as it is now (soft lock, DECISIONS §8.7).
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { listHoursEntries, listCampDays } from '@/lib/hours/queries'
import { buildHoursWorkbook } from '@/lib/hours/xlsx'

export async function GET(_request: Request, ctx: RouteContext<'/api/hours-exports/[id]'>) {
  const { id } = await ctx.params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'לא מחובר' }, { status: 401 })

  // RLS: own exports, or any export for admins.
  const { data: exp, error } = await supabase
    .from('hours_exports')
    .select('staff_id, title, date_range_start, date_range_end, file_name, staff:staff!hours_exports_staff_id_fkey ( full_name )')
    .eq('id', id)
    .maybeSingle()
  if (error) {
    console.error('[api/hours-exports] query failed', error)
    return NextResponse.json({ error: `שליפת הדוח נכשלה: ${error.message}` }, { status: 500 })
  }
  if (!exp) return NextResponse.json({ error: 'הדוח לא נמצא' }, { status: 404 })

  const range = { staffId: exp.staff_id, start: exp.date_range_start, end: exp.date_range_end }
  let entries, campDays
  try {
    ;[entries, campDays] = await Promise.all([listHoursEntries(range), listCampDays(range)])
  } catch (err) {
    console.error('[api/hours-exports] data failed', err)
    const message = err instanceof Error ? err.message : String(err)
    return NextResponse.json({ error: `שליפת הנתונים נכשלה: ${message}` }, { status: 500 })
  }

  const buffer = buildHoursWorkbook({
    title: exp.title,
    staffName: (exp as unknown as { staff: { full_name: string } | null }).staff?.full_name ?? '',
    start: exp.date_range_start,
    end: exp.date_range_end,
    entries,
    campDays,
    generatedAt: new Date(),
  })

  return new Response(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(exp.file_name)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}