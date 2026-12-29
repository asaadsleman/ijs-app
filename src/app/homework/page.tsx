import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listHomeworks } from '@/lib/homework/queries'
import { todayInIsrael } from '@/lib/camps/queries'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { SUBJECTS } from '@/lib/staff/schema'
import { formatIsoDate } from '@/lib/tasks/labels'
import { BookOpen } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { SubjectBadge } from '@/components/subject-badge'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'

export default async function HomeworkListPage({ searchParams }: PageProps<"/homework">) {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')
  const params = await searchParams

  // Admins can filter by subject; instructors only ever see their own (RLS).
  const subject =
    me.isAdmin && typeof params.subject === 'string' && (SUBJECTS as readonly string[]).includes(params.subject)
      ? (params.subject as Subject)
      : undefined
  const homeworks = await listHomeworks({ subject })
  const today = todayInIsrael()

  return (
    <div dir="rtl" className="container mx-auto max-w-4xl p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">שיעורי בית</h1>
        <Link href="/homework/new" className={buttonVariants()}>
          שיעורי בית חדשים
        </Link>
      </div>

      {me.isAdmin && (
        <nav className="mb-4 flex flex-wrap gap-2">
          <Link
            href="/homework"
            className={buttonVariants({ variant: subject ? 'outline' : 'default', size: 'sm' })}
          >
            הכל
          </Link>
          {SUBJECTS.map((s) => (
            <Link
              key={s}
              href={`/homework?subject=${s}`}
              className={buttonVariants({ variant: subject === s ? 'default' : 'outline', size: 'sm' })}
            >
              {SUBJECT_LABEL_HE[s]}
            </Link>
          ))}
        </nav>
      )}

      {homeworks.length === 0 ? (
        <EmptyState icon={BookOpen} text="אין שיעורי בית." />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
          {homeworks.map((h) => {
            const open = h.assigned_at <= today && today <= h.due_at
            return (
              <li key={h.id}>
                <Link href={`/homework/${h.id}`} className="flex flex-col gap-1 p-3 hover:bg-muted/50">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{h.name}</span>
                    <SubjectBadge subject={h.subject} />
                    {open && <Badge>פתוח להגשה</Badge>}
                  </div>
                  <div className="flex flex-wrap gap-x-4 text-xs text-muted-foreground">
                    <span>
                      {formatIsoDate(h.assigned_at)} – {formatIsoDate(h.due_at)}
                    </span>
                    {h.camp && <span>מחנה: {h.camp.name}</span>}
                    <span>
                      הוגשו {h.submitted} מתוך {h.total}
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}