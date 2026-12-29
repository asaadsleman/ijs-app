import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listCamps, todayInIsrael } from '@/lib/camps/queries'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { listTasks } from '@/lib/tasks/queries'
import { listHomeworksForLinking } from '@/lib/homework/queries'
import {
  listHoursEntries,
  listCampDays,
  listMarkedDaysByCamp,
  listStaffForHours,
} from '@/lib/hours/queries'
import { monthRange, shiftMonth } from '@/lib/hours/schema'
import { formatIsoDate } from '@/lib/tasks/labels'
import { buttonVariants } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { HoursEntryForm } from './hours-entry-form'
import { HoursEntriesList } from './hours-entries-list'
import { CampDaysEditor } from './camp-days-editor'
import { StaffPicker } from './staff-picker'

const MONTH_FMT = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function HoursPage({ searchParams }: PageProps<'/hours'>) {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')
  const params = await searchParams

  const today = todayInIsrael()
  const month =
    typeof params.month === 'string' && /^\d{4}-\d{2}$/.test(params.month)
      ? params.month
      : today.slice(0, 7)
  const staffId =
    me.isAdmin && typeof params.staff === 'string' && /^[0-9a-f-]{36}$/i.test(params.staff)
      ? params.staff
      : me.id
  const viewingSelf = staffId === me.id
  const { start, end } = monthRange(month)

  const cohortYear = await getCurrentCohortYear()
  const [entries, campDays, camps, tasks, markedByCamp, staffList, homeworks] = await Promise.all([
    listHoursEntries({ staffId, start, end }),
    listCampDays({ staffId, start, end }),
    viewingSelf && cohortYear != null ? listCamps({ cohortYear, filter: 'all' }) : Promise.resolve([]),
    viewingSelf ? listTasks({ view: 'all', staffId: me.id }) : Promise.resolve([]),
    viewingSelf ? listMarkedDaysByCamp(me.id) : Promise.resolve({}),
    me.isAdmin ? listStaffForHours() : Promise.resolve([]),
    viewingSelf ? listHomeworksForLinking() : Promise.resolve([]),
  ])

  const totalHours = Math.round(entries.reduce((s, e) => s + e.duration_hours, 0) * 100) / 100
  const linkOptions = [
    ...camps.map((c) => ({ value: `camp:${c.id}`, label: `מחנה: ${c.name}` })),
    ...tasks.map((t) => ({ value: `task:${t.id}`, label: `משימה: ${t.title}` })),
    ...homeworks.map((h) => ({ value: `homework:${h.id}`, label: `שיעורי בית: ${h.name}` })),
  ]
  const qs = (m: string) => `/hours?month=${m}${viewingSelf ? '' : `&staff=${staffId}`}`
  const viewedName = viewingSelf
    ? null
    : staffList.find((s) => s.id === staffId)?.full_name ?? 'איש צוות'

  return (
    <div dir="rtl" className="container mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">
          דיווח שעות{viewedName ? ` · ${viewedName}` : ''}
        </h1>
        <Link
          href={viewingSelf ? '/hours/export' : `/hours/export?staff=${staffId}`}
          className={buttonVariants({ variant: 'outline' })}
        >
          הפקת דוח XLSX
        </Link>
      </div>

      {me.isAdmin && (
        <StaffPicker staff={staffList} selected={staffId} month={month} myId={me.id} />
      )}

      <div className="flex items-center gap-3">
        <Link href={qs(shiftMonth(month, -1))} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          → הקודם
        </Link>
        <span className="min-w-32 text-center font-semibold">
          {MONTH_FMT.format(new Date(`${month}-01T00:00:00Z`))}
        </span>
        <Link href={qs(shiftMonth(month, 1))} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          הבא ←
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="text-3xl font-bold text-primary">{totalHours}</div>
            <div className="text-sm text-muted-foreground">שעות החודש</div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6">
            <div className="text-3xl font-bold text-primary">{campDays.length}</div>
            <div className="text-sm text-muted-foreground">ימי מחנה החודש</div>
          </CardContent>
        </Card>
      </div>

      {viewingSelf && (
        <Card>
          <CardHeader>
            <CardTitle>הוספת שעות</CardTitle>
          </CardHeader>
          <CardContent>
            <HoursEntryForm linkOptions={linkOptions} defaultDate={today} />
          </CardContent>
        </Card>
      )}

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">שעות עבודה</h2>
        <HoursEntriesList entries={entries} editable={viewingSelf} linkOptions={linkOptions} />
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">ימי מחנה</h2>
        {campDays.length === 0 ? (
          <p className="text-sm text-muted-foreground">לא סומנו ימי מחנה בחודש זה.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm text-sm">
            {campDays.map((d) => (
              <li key={d.id} className="flex justify-between p-3">
                <span>{formatIsoDate(d.attendance_date)}</span>
                <span className="text-muted-foreground">{d.camp.name}</span>
              </li>
            ))}
          </ul>
        )}
        {viewingSelf && camps.length > 0 && (
          <CampDaysEditor
            camps={camps.map((c) => ({ id: c.id, name: c.name, start: c.start_date, end: c.end_date }))}
            markedByCamp={markedByCamp}
          />
        )}
      </section>
    </div>
  )
}