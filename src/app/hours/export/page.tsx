import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listHoursExports, listStaffForHours } from '@/lib/hours/queries'
import { monthRange } from '@/lib/hours/schema'
import { todayInIsrael } from '@/lib/camps/queries'
import { formatIsoDate, timestampToIsraelDate } from '@/lib/tasks/labels'
import { ExportForm } from './export-form'
import { DownloadExportLink } from './download-link'

export default async function HoursExportPage({ searchParams }: PageProps<'/hours/export'>) {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')
  const params = await searchParams

  const staffParam =
    me.isAdmin && typeof params.staff === 'string' && /^[0-9a-f-]{36}$/i.test(params.staff)
      ? params.staff
      : me.id

  const [staffList, exports] = await Promise.all([
    me.isAdmin ? listStaffForHours() : Promise.resolve([]),
    // Admins see everyone's history; others see their own (RLS enforces it too).
    listHoursExports({ staffId: me.isAdmin ? undefined : me.id }),
  ])

  const { start, end } = monthRange(todayInIsrael().slice(0, 7))

  return (
    <div dir="rtl" className="container mx-auto max-w-3xl space-y-8 p-6">
      <div>
        <div className="mb-4">
          <Link href="/hours" className="text-primary hover:underline">
            → חזרה לדיווח שעות
          </Link>
        </div>
        <h1 className="mb-2 text-3xl font-bold tracking-tight">הפקת דוח שעות</h1>
        <p className="text-sm text-muted-foreground">
          הקובץ כולל גיליון סיכום, שעות עבודה וימי מחנה לטווח שנבחר. הורדה חוזרת מפיקה את הקובץ מהנתונים העדכניים.
        </p>
      </div>

      <ExportForm
        staff={me.isAdmin ? staffList.map((s) => ({ id: s.id, full_name: s.full_name })) : []}
        defaultStaffId={staffParam}
        defaultStart={start}
        defaultEnd={end}
      />

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">היסטוריית דוחות</h2>
        {exports.length === 0 ? (
          <p className="text-sm text-muted-foreground">עדיין לא הופקו דוחות.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm text-sm">
            {exports.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 p-3">
                <div className="min-w-0 space-y-0.5">
                  <div className="font-medium">
                    {x.title}
                    {me.isAdmin && x.staff && (
                      <span className="text-muted-foreground"> · {x.staff.full_name}</span>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {formatIsoDate(x.date_range_start)} – {formatIsoDate(x.date_range_end)} ·{' '}
                    {Number(x.total_hours)} שעות · {x.total_camp_days} ימי מחנה · הופק{' '}
                    {formatIsoDate(timestampToIsraelDate(x.exported_at))}
                  </div>
                </div>
                <DownloadExportLink id={x.id} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}