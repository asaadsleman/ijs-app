import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { ListTodo } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { SubjectBadge } from '@/components/subject-badge'
import { TASK_STATUS_LABEL_HE, formatIsoDate } from '@/lib/tasks/labels'
import type { TaskSummary } from '@/lib/tasks/queries'

// Shared list used by /tasks, the camp page and the dashboard.
export function TaskList({
  tasks,
  today,
  empty,
  showCamp = true,
}: {
  tasks: TaskSummary[]
  today: string
  empty: string
  showCamp?: boolean
}) {
  if (tasks.length === 0) return <EmptyState icon={ListTodo} text={empty} />

  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
      {tasks.map((t) => {
        const overdue = t.status === 'open' && t.due_at < today
        return (
          <li key={t.id}>
            <Link href={`/tasks/${t.id}`} className="flex flex-col gap-1 p-3 hover:bg-muted/50">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{t.title}</span>
                {t.status !== 'open' && (
                  <Badge variant="secondary">{TASK_STATUS_LABEL_HE[t.status]}</Badge>
                )}
                {t.subject && <SubjectBadge subject={t.subject} />}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                <span className={overdue ? 'font-semibold text-destructive' : ''}>
                  יעד: {formatIsoDate(t.due_at)}
                  {overdue && ' (באיחור)'}
                </span>
                {showCamp && t.camp && <span>מחנה: {t.camp.name}</span>}
                {t.assignees.length > 0 && (
                  <span>אחראים: {t.assignees.map((a) => a.full_name).join(', ')}</span>
                )}
              </div>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}