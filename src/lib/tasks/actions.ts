'use server'

import { z } from 'zod'
import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getCurrentStaff, type CurrentStaff } from '@/lib/auth/current-staff'
import { getDriveClient, ensureTaskFolder, trashDriveFile, logDriveOp, sanitizeDriveName } from '@/lib/drive'
import { startResumableUpload } from '@/lib/drive/upload'
import {
  TaskFieldsSchema,
  UpdateTaskSchema,
  TASK_STATUSES,
  type TaskActionResult,
  type TaskFieldsInput,
  type UpdateTaskInput,
} from './schema'
import { reminderDateToTimestamp } from './labels'

function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? 'נתונים לא תקינים'
}

async function requireStaff(): Promise<CurrentStaff | null> {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) return null
  return me
}

// Creator, any assignee, or admin (same rule as the can_edit_task() SQL helper).
async function canEditTask(taskId: string): Promise<boolean> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('can_edit_task', { p_task_id: taskId })
  return !error && data === true
}

function revalidateTask(taskId: string, campId?: string | null) {
  revalidatePath('/tasks')
  revalidatePath(`/tasks/${taskId}`)
  revalidatePath('/')
  if (campId) revalidatePath(`/camps/${campId}`)
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------

export async function createTask(
  input: TaskFieldsInput
): Promise<TaskActionResult<{ id: string }>> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = TaskFieldsSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data

  const supabase = await createClient()
  const { data: task, error } = await supabase
    .from('tasks')
    .insert({
      title: v.title,
      description: v.description,
      camp_id: v.campId,
      subject: v.subject,
      start_date: v.startDate,
      due_at: v.dueDate,
      notify_at: v.reminderDate ? reminderDateToTimestamp(v.reminderDate) : null,
      created_by: me.id,
      updated_by: me.id,
    })
    .select('id')
    .single()
  if (error || !task) return { ok: false, error: error?.message ?? 'יצירת המשימה נכשלה' }

  const { error: aErr } = await supabase
    .from('task_assignees')
    .insert([...new Set(v.assigneeIds)].map((staff_id) => ({ task_id: task.id, staff_id })))
  if (aErr) {
    // Don't leave a task nobody is assigned to.
    await createAdminClient().from('tasks').update({ deleted_at: new Date().toISOString() }).eq('id', task.id)
    return { ok: false, error: `שמירת האחראים נכשלה: ${aErr.message}` }
  }

  revalidateTask(task.id, v.campId)
  return { ok: true, id: task.id }
}

export async function updateTask(input: UpdateTaskInput): Promise<TaskActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = UpdateTaskSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const v = parsed.data
  if (!(await canEditTask(v.id))) return { ok: false, error: 'אין הרשאה לערוך משימה זו' }

  const supabase = await createClient()
  const { error } = await supabase
    .from('tasks')
    .update({
      title: v.title,
      description: v.description,
      camp_id: v.campId,
      subject: v.subject,
      start_date: v.startDate,
      due_at: v.dueDate,
      notify_at: v.reminderDate ? reminderDateToTimestamp(v.reminderDate) : null,
      updated_by: me.id,
    })
    .eq('id', v.id)
  if (error) return { ok: false, error: error.message }

  // Sync assignees: add new first, then remove dropped ones (so an assignee
  // removing themselves still has edit rights while the change is applied).
  const wanted = new Set(v.assigneeIds)
  const { data: current, error: cErr } = await supabase
    .from('task_assignees')
    .select('staff_id')
    .eq('task_id', v.id)
  if (cErr) return { ok: false, error: cErr.message }
  const have = new Set((current ?? []).map((r: { staff_id: string }) => r.staff_id))

  const toAdd = [...wanted].filter((id) => !have.has(id))
  const toRemove = [...have].filter((id) => !wanted.has(id))
  if (toAdd.length > 0) {
    const { error: addErr } = await supabase
      .from('task_assignees')
      .insert(toAdd.map((staff_id) => ({ task_id: v.id, staff_id })))
    if (addErr) return { ok: false, error: addErr.message }
  }
  if (toRemove.length > 0) {
    const { error: rmErr } = await supabase
      .from('task_assignees')
      .delete()
      .eq('task_id', v.id)
      .in('staff_id', toRemove)
    if (rmErr) return { ok: false, error: rmErr.message }
  }

  revalidateTask(v.id, v.campId)
  return { ok: true }
}

const StatusSchema = z.object({ id: z.uuid(), status: z.enum(TASK_STATUSES) })

export async function setTaskStatus(
  input: z.infer<typeof StatusSchema>
): Promise<TaskActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = StatusSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }
  const { id, status } = parsed.data
  if (!(await canEditTask(id))) return { ok: false, error: 'אין הרשאה לעדכן משימה זו' }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tasks')
    .update({
      status,
      completed_at: status === 'done' ? new Date().toISOString() : null,
      completed_by: status === 'done' ? me.id : null,
      updated_by: me.id,
    })
    .eq('id', id)
    .select('camp_id')
    .maybeSingle()
  if (error) return { ok: false, error: error.message }

  revalidateTask(id, (data as { camp_id: string | null } | null)?.camp_id)
  return { ok: true }
}

const IdSchema = z.object({ id: z.uuid() })

// Soft delete: creator or admin only. Done with the admin client after the
// check, because the soft-deleted row no longer passes the SELECT policy.
export async function deleteTask(input: z.infer<typeof IdSchema>): Promise<TaskActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = IdSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: firstIssue(parsed.error) }

  const supabase = await createClient()
  const { data: task } = await supabase
    .from('tasks')
    .select('id, created_by, camp_id')
    .eq('id', parsed.data.id)
    .is('deleted_at', null)
    .maybeSingle()
  if (!task) return { ok: false, error: 'המשימה לא נמצאה' }
  if (!me.isAdmin && task.created_by !== me.id) {
    return { ok: false, error: 'רק יוצר/ת המשימה או מנהל/ת יכולים למחוק' }
  }

  const { error } = await createAdminClient()
    .from('tasks')
    .update({ deleted_at: new Date().toISOString(), updated_by: me.id })
    .eq('id', task.id)
  if (error) return { ok: false, error: error.message }

  revalidateTask(task.id, task.camp_id)
  return { ok: true }
}

// ---------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------

const StartUploadSchema = z.object({
  taskId: z.uuid(),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().max(255),
  size: z.number().int().positive(),
})

export async function startAttachmentUpload(
  input: z.infer<typeof StartUploadSchema>
): Promise<TaskActionResult<{ sessionUrl: string }>> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = StartUploadSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'קובץ לא תקין' }
  const v = parsed.data
  if (!(await canEditTask(v.taskId))) return { ok: false, error: 'אין הרשאה להוסיף קבצים למשימה זו' }

  try {
    const folderId = await ensureTaskFolder(v.taskId)
    const sessionUrl = await startResumableUpload({
      name: sanitizeDriveName(v.filename, 200),
      mimeType: v.mimeType || 'application/octet-stream',
      size: v.size,
      parentId: folderId,
    })
    return { ok: true, sessionUrl }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    await logDriveOp({
      operation: 'upload_file',
      entityType: 'task_attachment',
      entityId: v.taskId,
      driveFileId: null,
      status: 'error',
      errorMessage: message,
    })
    return { ok: false, error: 'פתיחת ההעלאה ל-Drive נכשלה' }
  }
}

const FinalizeSchema = z.object({ taskId: z.uuid(), driveFileId: z.string().min(1).max(200) })

export async function finalizeAttachment(
  input: z.infer<typeof FinalizeSchema>
): Promise<TaskActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = FinalizeSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'נתונים לא תקינים' }
  const v = parsed.data
  if (!(await canEditTask(v.taskId))) return { ok: false, error: 'אין הרשאה' }

  // Trust Drive, not the browser: the file must sit in this task's folder.
  const admin = createAdminClient()
  const { data: task } = await admin
    .from('tasks')
    .select('drive_folder_id, camp_id')
    .eq('id', v.taskId)
    .maybeSingle()
  if (!task?.drive_folder_id) return { ok: false, error: 'תיקיית המשימה לא נמצאה' }

  const { data: file } = await getDriveClient().files.get({
    fileId: v.driveFileId,
    fields: 'id,name,mimeType,size,parents,webViewLink',
  })
  if (!file.id || !file.parents?.includes(task.drive_folder_id)) {
    return { ok: false, error: 'הקובץ לא שייך למשימה זו' }
  }

  const supabase = await createClient()
  const { error } = await supabase.from('task_attachments').insert({
    task_id: v.taskId,
    drive_file_id: file.id,
    drive_url: file.webViewLink ?? `https://drive.google.com/file/d/${file.id}/view`,
    filename: file.name ?? 'file',
    mime_type: file.mimeType ?? 'application/octet-stream',
    size_bytes: Number(file.size ?? 0),
    uploaded_by: me.id,
  })
  await logDriveOp({
    operation: 'upload_file',
    entityType: 'task_attachment',
    entityId: v.taskId,
    driveFileId: file.id,
    status: error ? 'error' : 'success',
    errorMessage: error?.message,
  })
  if (error) return { ok: false, error: error.message }

  revalidateTask(v.taskId, task.camp_id)
  return { ok: true }
}

const RemoveAttachmentSchema = z.object({ attachmentId: z.uuid() })

// Uploader, task creator, or admin. The Drive file goes to Drive's trash.
export async function removeAttachment(
  input: z.infer<typeof RemoveAttachmentSchema>
): Promise<TaskActionResult> {
  const me = await requireStaff()
  if (!me) return { ok: false, error: 'לא מחובר' }
  const parsed = RemoveAttachmentSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: 'נתונים לא תקינים' }

  const supabase = await createClient()
  const { data: att } = await supabase
    .from('task_attachments')
    .select('id, task_id, drive_file_id, uploaded_by, task:tasks ( created_by, camp_id )')
    .eq('id', parsed.data.attachmentId)
    .maybeSingle()
  if (!att) return { ok: false, error: 'הקובץ לא נמצא' }

  const task = (att as unknown as { task: { created_by: string; camp_id: string | null } | null }).task
  if (!me.isAdmin && att.uploaded_by !== me.id && task?.created_by !== me.id) {
    return { ok: false, error: 'רק מי שהעלה את הקובץ, יוצר/ת המשימה או מנהל/ת יכולים להסיר' }
  }

  const { error } = await createAdminClient().from('task_attachments').delete().eq('id', att.id)
  if (error) return { ok: false, error: error.message }

  try {
    await trashDriveFile(att.drive_file_id, {
      entityType: 'task_attachment',
      entityId: att.task_id,
      operation: 'delete_file',
    })
  } catch {
    // Already logged by trashDriveFile; the DB row is gone, so the app is consistent.
  }

  revalidateTask(att.task_id, task?.camp_id)
  return { ok: true }
}