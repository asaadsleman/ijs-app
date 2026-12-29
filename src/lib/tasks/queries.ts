import { createClient } from '@/lib/supabase/server'
import type { Subject } from '@/lib/students/labels'
import type { TaskStatus } from './schema'

export type TaskSummary = {
  id: string
  title: string
  subject: Subject | null
  status: TaskStatus
  start_date: string
  due_at: string
  notify_at: string | null
  created_by: string
  camp: { id: string; name: string } | null
  assignees: { id: string; full_name: string }[]
}

export type TaskAttachment = {
  id: string
  filename: string
  mime_type: string
  size_bytes: number
  uploaded_by: string
  uploaded_at: string
}

export type TaskDetail = TaskSummary & {
  description: string
  completed_at: string | null
  completed_by_name: string | null
  creator_name: string | null
  attachments: TaskAttachment[]
}

export type TaskView = 'mine' | 'all' | 'done'

const SUMMARY_SELECT = `
  id, title, subject, status, start_date, due_at, notify_at, created_by,
  camp:camps ( id, name ),
  task_assignees ( staff:staff ( id, full_name ) )
`

type RawSummary = Omit<TaskSummary, 'assignees' | 'camp'> & {
  camp: { id: string; name: string } | null
  task_assignees: { staff: { id: string; full_name: string } | null }[]
}

function toSummary(r: RawSummary): TaskSummary {
  const { task_assignees, ...rest } = r
  return {
    ...rest,
    assignees: task_assignees
      .map((a) => a.staff)
      .filter((s): s is { id: string; full_name: string } => s !== null)
      .sort((a, b) => a.full_name.localeCompare(b.full_name, 'he')),
  }
}

async function taskIdsAssignedTo(staffId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('task_assignees')
    .select('task_id')
    .eq('staff_id', staffId)
  if (error) throw error
  return (data ?? []).map((r: { task_id: string }) => r.task_id)
}

// RLS decides which tasks the viewer can see at all (DECISIONS §9).
export async function listTasks(opts: { view: TaskView; staffId: string }): Promise<TaskSummary[]> {
  const supabase = await createClient()
  let query = supabase.from('tasks').select(SUMMARY_SELECT).is('deleted_at', null)

  if (opts.view === 'mine') {
    const ids = await taskIdsAssignedTo(opts.staffId)
    if (ids.length === 0) return []
    query = query.in('id', ids).eq('status', 'open').order('due_at', { ascending: true })
  } else if (opts.view === 'all') {
    query = query.eq('status', 'open').order('due_at', { ascending: true })
  } else {
    query = query
      .in('status', ['done', 'cancelled'])
      .order('updated_at', { ascending: false })
      .limit(100)
  }

  const { data, error } = await query
  if (error) throw error
  return ((data ?? []) as unknown as RawSummary[]).map(toSummary)
}

export async function listTasksForCamp(campId: string): Promise<TaskSummary[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .select(SUMMARY_SELECT)
    .is('deleted_at', null)
    .eq('camp_id', campId)
    .order('status', { ascending: true })
    .order('due_at', { ascending: true })
  if (error) throw error
  return ((data ?? []) as unknown as RawSummary[]).map(toSummary)
}

// Dashboard: my open tasks + reminders that are due.
export async function getMyTaskOverview(staffId: string): Promise<{
  open: TaskSummary[]
  reminders: TaskSummary[]
}> {
  const supabase = await createClient()
  const ids = await taskIdsAssignedTo(staffId)

  const [openRes, remindRes] = await Promise.all([
    ids.length === 0
      ? Promise.resolve({ data: [], error: null })
      : supabase
          .from('tasks')
          .select(SUMMARY_SELECT)
          .is('deleted_at', null)
          .eq('status', 'open')
          .in('id', ids)
          .order('due_at', { ascending: true }),
    // Reminders: open tasks I'm assigned to or created, whose reminder time has passed.
    supabase
      .from('tasks')
      .select(SUMMARY_SELECT)
      .is('deleted_at', null)
      .eq('status', 'open')
      .lte('notify_at', new Date().toISOString())
      .or(
        ids.length > 0
          ? `created_by.eq.${staffId},id.in.(${ids.join(',')})`
          : `created_by.eq.${staffId}`
      )
      .order('notify_at', { ascending: true }),
  ])
  if (openRes.error) throw openRes.error
  if (remindRes.error) throw remindRes.error
  return {
    open: ((openRes.data ?? []) as unknown as RawSummary[]).map(toSummary),
    reminders: ((remindRes.data ?? []) as unknown as RawSummary[]).map(toSummary),
  }
}

export async function getTask(id: string): Promise<TaskDetail | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .select(
      `${SUMMARY_SELECT},
       description, completed_at,
       creator:staff!tasks_created_by_fkey ( full_name ),
       completer:staff!tasks_completed_by_fkey ( full_name ),
       task_attachments ( id, filename, mime_type, size_bytes, uploaded_by, uploaded_at )`
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle()
  if (error) throw error
  if (!data) return null

  const raw = data as unknown as RawSummary & {
    description: string
    completed_at: string | null
    creator: { full_name: string } | null
    completer: { full_name: string } | null
    task_attachments: TaskAttachment[]
  }
  const { description, completed_at, creator, completer, task_attachments, ...summary } = raw
  return {
    ...toSummary(summary),
    description,
    completed_at,
    creator_name: creator?.full_name ?? null,
    completed_by_name: completer?.full_name ?? null,
    attachments: [...task_attachments].sort((a, b) =>
      a.uploaded_at.localeCompare(b.uploaded_at)
    ),
  }
}

export type AssignableStaff = { id: string; full_name: string }

export async function listAssignableStaff(): Promise<AssignableStaff[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('staff')
    .select('id, full_name, is_admin, instructor_subject')
    .eq('is_active', true)
    .order('full_name', { ascending: true })
  if (error) throw error
  return (data ?? [])
    .filter(
      (s: { is_admin: boolean; instructor_subject: string | null }) =>
        s.is_admin || s.instructor_subject !== null
    )
    .map((s: { id: string; full_name: string }) => ({ id: s.id, full_name: s.full_name }))
}