import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { listCamps } from '@/lib/camps/queries'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { getTask, listAssignableStaff } from '@/lib/tasks/queries'
import { timestampToIsraelDate } from '@/lib/tasks/labels'
import { TaskForm } from '../../task-form'

export default async function EditTaskPage({ params }: PageProps<'/tasks/[id]/edit'>) {
  const { id } = await params
  const task = await getTask(id)
  if (!task) notFound()

  const supabase = await createClient()
  const { data: canEdit } = await supabase.rpc('can_edit_task', { p_task_id: id })
  if (canEdit !== true) redirect(`/tasks/${id}`)

  const cohortYear = await getCurrentCohortYear()
  const [camps, staff] = await Promise.all([
    cohortYear != null ? listCamps({ cohortYear, filter: 'all' }) : Promise.resolve([]),
    listAssignableStaff(),
  ])
  // Keep the current camp selectable even if it's from another cohort.
  const campOptions = camps.map((c) => ({ id: c.id, name: c.name }))
  if (task.camp && !campOptions.some((c) => c.id === task.camp!.id)) campOptions.unshift(task.camp)
  // Same for assignees who are no longer active.
  const staffOptions = [...staff]
  for (const a of task.assignees) if (!staffOptions.some((s) => s.id === a.id)) staffOptions.push(a)

  return (
    <div dir="rtl" className="container mx-auto max-w-2xl p-6">
      <div className="mb-4">
        <Link href={`/tasks/${id}`} className="text-primary hover:underline">
          → חזרה למשימה
        </Link>
      </div>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">עריכת משימה</h1>
      <TaskForm
        camps={campOptions}
        staff={staffOptions}
        initial={{
          id: task.id,
          title: task.title,
          description: task.description,
          campId: task.camp?.id ?? null,
          subject: task.subject,
          startDate: task.start_date,
          dueDate: task.due_at,
          reminderDate: task.notify_at ? timestampToIsraelDate(task.notify_at) : null,
          assigneeIds: task.assignees.map((a) => a.id),
        }}
      />
    </div>
  )
}