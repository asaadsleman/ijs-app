import Link from 'next/link'
import { redirect } from 'next/navigation'
import { CalendarDays, MapPin, NotebookPen, Users, AlertTriangle, ListTodo, BellRing } from 'lucide-react'
import { TaskList } from './tasks/task-list'
import { getDashboardData } from '@/lib/dashboard/queries'
import { countdownLabel } from '@/lib/camps/countdown'
import { SubjectBadge } from '@/components/subject-badge'
import type { Subject } from '@/lib/students/labels'
import { CAMP_TYPE_LABEL_HE } from '@/lib/camps/labels'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function formatRange(start: string, end: string): string {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`
}

export default async function HomePage() {
  const data = await getDashboardData()
  if (!data) redirect('/login')

  const subjects: Subject[] = data.isAdmin
    ? ['chemistry', 'math', 'physics', 'cs']
    : data.instructorSubject
      ? [data.instructorSubject]
      : []

  return (
    <div dir="rtl" className="container mx-auto max-w-4xl space-y-6 p-6">
      <div>
        <h1 className="text-3xl font-bold">שלום {data.firstName}</h1>
        {data.cohortYear != null && (
          <p className="mt-1 text-muted-foreground">
            מחזור {data.cohortYear}–{data.cohortYear + 1}
          </p>
        )}
      </div>

      {data.isAdmin && data.staffWithoutRole != null && data.staffWithoutRole > 0 && (
        <Link
          href="/admin/staff"
          className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 hover:bg-amber-100"
        >
          <AlertTriangle className="size-4 shrink-0" />
          {data.staffWithoutRole === 1
            ? 'איש צוות אחד ממתין להגדרת תפקיד'
            : `${data.staffWithoutRole} אנשי צוות ממתינים להגדרת תפקיד`}
        </Link>
      )}

      {data.reminders.length > 0 && (
        <Card className="border-amber-300">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BellRing className="size-5 text-amber-600" />
              תזכורות
            </CardTitle>
          </CardHeader>
          <CardContent>
            <TaskList tasks={data.reminders} today={data.today} empty="" />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <ListTodo className="size-5 text-primary" />
              המשימות הפתוחות שלי
            </span>
            <Link href="/tasks" className="text-sm font-normal text-primary hover:underline">
              לכל המשימות
            </Link>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <TaskList
            tasks={data.myTasks.slice(0, 5)}
            today={data.today}
            empty="אין משימות פתוחות שמוקצות לך."
          />
          {data.myTasks.length > 5 && (
            <p className="mt-2 text-xs text-muted-foreground">
              ועוד {data.myTasks.length - 5} משימות
            </p>
          )}
        </CardContent>
      </Card>

      {data.cohortYear == null ? (
        <p className="text-muted-foreground">אין מחזור פעיל במערכת.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {/* Next camp */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CalendarDays className="size-5 text-primary" />
                המחנה הבא
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.nextCamp ? (
                <Link href={`/camps/${data.nextCamp.id}`} className="block space-y-2 hover:opacity-80">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-lg font-semibold">{data.nextCamp.name}</span>
                    <Badge>
                      {countdownLabel(data.today, data.nextCamp.start_date, data.nextCamp.end_date)}
                    </Badge>
                  </div>
                  <div className="text-sm text-muted-foreground">
                    {CAMP_TYPE_LABEL_HE[data.nextCamp.camp_type]} ·{' '}
                    {formatRange(data.nextCamp.start_date, data.nextCamp.end_date)}
                  </div>
                  {data.nextCamp.location && (
                    <div className="flex items-center gap-1 text-sm text-muted-foreground">
                      <MapPin className="size-3.5" />
                      {data.nextCamp.location}
                    </div>
                  )}
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">אין מחנות קרובים במחזור הנוכחי.</p>
              )}
            </CardContent>
          </Card>

          {/* Notes still to write for the last camp that ended */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <NotebookPen className="size-5 text-primary" />
                הערות לכתוב
              </CardTitle>
            </CardHeader>
            <CardContent>
              {data.lastCamp ? (
                <Link href={`/camps/${data.lastCamp.camp.id}`} className="block space-y-2 hover:opacity-80">
                  <div className="text-sm text-muted-foreground">
                    {data.lastCamp.camp.name} · הסתיים{' '}
                    {formatDate(data.lastCamp.camp.end_date)}
                  </div>
                  {data.lastCamp.total === 0 ? (
                    <p className="text-sm">אין הערות לכתוב במחנה זה.</p>
                  ) : data.lastCamp.toWrite === 0 ? (
                    <p className="text-lg font-semibold">כל ההערות נכתבו ✓</p>
                  ) : (
                    <p>
                      <span className="text-3xl font-bold text-primary">{data.lastCamp.toWrite}</span>
                      <span className="text-muted-foreground"> מתוך {data.lastCamp.total} עדיין לכתוב</span>
                    </p>
                  )}
                </Link>
              ) : (
                <p className="text-sm text-muted-foreground">עדיין לא הסתיים אף מחנה במחזור.</p>
              )}
            </CardContent>
          </Card>

          {/* Cohort stats */}
          {data.students && (
            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Users className="size-5 text-primary" />
                  תלמידים פעילים
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Link href="/students" className="block hover:opacity-80">
                  <div className="flex flex-wrap items-end gap-6">
                    <div>
                      <div className="text-3xl font-bold">{data.students.total}</div>
                      <div className="text-xs text-muted-foreground">סה״כ</div>
                    </div>
                    {subjects.map((s) => (
                      <div key={s} className="space-y-1">
                        <div className="text-xl font-semibold">{data.students!.bySubject[s]}</div>
                        <SubjectBadge subject={s} />
                      </div>
                    ))}
                  </div>
                </Link>
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </div>
  )
}