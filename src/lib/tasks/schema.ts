import { z } from 'zod'
import { SUBJECTS } from '@/lib/staff/schema'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'תאריך לא תקין')

export const TASK_STATUSES = ['open', 'done', 'cancelled'] as const
export type TaskStatus = (typeof TASK_STATUSES)[number]

export const TaskFieldsSchema = z
  .object({
    title: z.string().trim().min(1, 'יש להזין כותרת').max(200),
    description: z.string().max(10_000),
    campId: z.uuid().nullable(),
    subject: z.enum(SUBJECTS).nullable(),
    startDate: isoDate,
    dueDate: isoDate,
    reminderDate: isoDate.nullable(),
    assigneeIds: z.array(z.uuid()).min(1, 'יש לבחור לפחות אחראי/ת אחד/ת'),
  })
  .refine((v) => v.dueDate >= v.startDate, {
    message: 'תאריך היעד לא יכול להיות לפני תאריך ההתחלה',
    path: ['dueDate'],
  })

export const UpdateTaskSchema = TaskFieldsSchema.and(z.object({ id: z.uuid() }))

export type TaskFieldsInput = z.input<typeof TaskFieldsSchema>
export type UpdateTaskInput = z.input<typeof UpdateTaskSchema>

export type TaskActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }