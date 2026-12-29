import Link from 'next/link'
import { BookOpen } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { EmptyState } from '@/components/empty-state'
import { SubjectBadge } from '@/components/subject-badge'
import { formatIsoDate } from '@/lib/tasks/labels'
import type { StudentHomeworkRow } from '@/lib/homework/queries'

export function StudentHomeworkHistory({ rows, today }: { rows: StudentHomeworkRow[]; today: string }) {
  return (
    <section className="space-y-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <BookOpen className="size-5 text-primary" aria-hidden />
        שיעורי בית
      </h2>
      {rows.length === 0 ? (
        <EmptyState icon={BookOpen} text="אין שיעורי בית." />
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-sm shadow-sm">
          {rows.map((r) => {
            const missing = r.submitted_at === null && r.homework.due_at < today
            return (
              <li key={r.id}>
                <Link
                  href={`/homework/${r.homework.id}`}
                  className="flex items-center justify-between gap-3 p-3 transition-colors hover:bg-primary/5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="font-medium">{r.homework.name}</div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <SubjectBadge subject={r.homework.subject} />
                      עד {formatIsoDate(r.homework.due_at)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r.grade_display && <span className="font-semibold">{r.grade_display}</span>}
                    {r.submitted_at ? (
                      <Badge variant="secondary" className="bg-green-100 text-green-800">הוגש</Badge>
                    ) : missing ? (
                      <Badge variant="destructive">לא הוגש</Badge>
                    ) : (
                      <Badge variant="outline">טרם הוגש</Badge>
                    )}
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}