import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { getTask } from '@/lib/tasks/queries'
import { todayInIsrael } from '@/lib/camps/queries'
import { SUBJECT_LABEL_HE } from '@/lib/students/labels'
import { TASK_STATUS_LABEL_HE, formatIsoDate, timestampToIsraelDate } from '@/lib/tasks/labels'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { TaskStatusActions } from './task-status-actions'
import { AttachmentsSection } from './attachments-section'

export default async function TaskDetailPage({ params }: PageProps<'/tasks/[id]'>) {
  const { id } = await params
  const me = await getCurrentStaff()
  if (!me) redirect('/login')
  const task = await getTask(id)
  if (!task) notFound()

  const supabase = await createClient()
  const { data: canEditData } = await supabase.rpc('can_edit_task', { p_task_id: id })
  const canEdit = canEditData === true
  const canDelete = me.isAdmin || task.created_by === me.id
  const today = todayInIsrael()
  const overdue = task.status === 'open' && task.due_at < today

  const fields: [string, string][] = [
    ['מקצוע', task.subject ? SUBJECT_LABEL_HE[task.subject] : 'כללי'],
    ['מחנה', task.camp?.name ?? '—'],
    ['תאריך התחלה', formatIsoDate(task.start_date)],
    ['תאריך יעד', formatIsoDate(task.due_at) + (overdue ? ' (באיחור)' : '')],
    ['תזכורת', task.notify_at ? formatIsoDate(timestampToIsraelDate(task.notify_at)) : '—'],
    ['אחראים', task.assignees.map((a) => a.full_name).join(', ') || '—'],
    ['נוצרה ע״י', task.creator_name ?? '—'],
  ]
  if (task.status === 'done') {
    fields.push([
      'בוצעה',
      `${task.completed_at ? formatIsoDate(timestampToIsraelDate(task.completed_at)) : ''} ${task.completed_by_name ?? ''}`.trim(),
    ])
  }

  return (
    <div dir="rtl" className="container mx-auto max-w-3xl p-6">
      <div className="mb-4">
        <Link href="/tasks" className="text-primary hover:underline">
          → חזרה למשימות
        </Link>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{task.title}</h1>
        <Badge variant={task.status === 'open' ? (overdue ? 'destructive' : 'default') : 'secondary'}>
          {overdue ? 'באיחור' : TASK_STATUS_LABEL_HE[task.status]}
        </Badge>
      </div>

      {(canEdit || canDelete) && (
        <div className="mb-6 flex flex-wrap gap-2">
          {canEdit && (
            <Link href={`/tasks/${task.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
              עריכה
            </Link>
          )}
          <TaskStatusActions taskId={task.id} status={task.status} canEdit={canEdit} canDelete={canDelete} />
        </div>
      )}

      {task.description && (
        <p className="mb-6 whitespace-pre-wrap rounded-lg bg-muted/40 p-4">{task.description}</p>
      )}

      <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border bg-card p-5 shadow-sm md:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <div className="text-xs text-muted-foreground">{label}</div>
            <div>{value}</div>
          </div>
        ))}
      </div>

      <AttachmentsSection
        taskId={task.id}
        attachments={task.attachments}
        canUpload={canEdit}
        currentStaffId={me.id}
        canRemoveAny={me.isAdmin || task.created_by === me.id}
      />
    </div>
  )
}