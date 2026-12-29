import { z } from 'zod'
import { SUBJECTS } from '@/lib/staff/schema'

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'תאריך לא תקין')

const HomeworkFields = z.object({
  name: z.string().trim().min(1, 'יש להזין שם').max(200),
  campId: z.uuid().nullable(),
  assignedAt: isoDate,
  dueAt: isoDate,
  gradingScheme: z.string().max(5000),
})

const dueAfterAssigned = {
  message: 'תאריך ההגשה לא יכול להיות לפני תאריך הנתינה',
  path: ['dueAt'],
}

export const CreateHomeworkSchema = HomeworkFields.extend({ subject: z.enum(SUBJECTS) }).refine(
  (v) => v.dueAt >= v.assignedAt,
  dueAfterAssigned
)

// Subject is fixed after creation: submission rows were created for it.
export const UpdateHomeworkSchema = HomeworkFields.extend({ id: z.uuid() }).refine(
  (v) => v.dueAt >= v.assignedAt,
  dueAfterAssigned
)

export const SubmissionSchema = z.object({
  id: z.uuid(),
  submitted: z.boolean(),
  submittedDate: isoDate.nullable(),
  grade: z.string().trim().max(200),
  notes: z.string().trim().max(5000),
})

export const SubjectChangeSchema = z
  .object({
    studentId: z.uuid(),
    subjectA: z.enum(SUBJECTS),
    subjectB: z.enum(SUBJECTS),
  })
  .refine((v) => v.subjectA !== v.subjectB, {
    message: 'שני המקצועות חייבים להיות שונים',
    path: ['subjectB'],
  })

export type CreateHomeworkInput = z.input<typeof CreateHomeworkSchema>
export type UpdateHomeworkInput = z.input<typeof UpdateHomeworkSchema>
export type SubmissionInput = z.input<typeof SubmissionSchema>
export type SubjectChangeInput = z.input<typeof SubjectChangeSchema>

export type HomeworkActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }