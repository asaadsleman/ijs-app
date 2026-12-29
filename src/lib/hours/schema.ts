import { z } from 'zod'

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'תאריך לא תקין')

// "none" | "camp:<uuid>" | "task:<uuid>" | "homework:<uuid>"
export const LinkSchema = z.union([
  z.literal('none'),
  z.string().regex(/^(camp|task|homework):[0-9a-f-]{36}$/i, 'קישור לא תקין'),
])

export const HoursEntrySchema = z.object({
  entryDate: isoDate,
  durationHours: z
    .number()
    .min(0.25, 'מינימום רבע שעה')
    .max(24, 'מקסימום 24 שעות ביום')
    .refine((n) => Number.isInteger(n * 4), 'יש להזין ברבעי שעה (למשל 1.25, 2.5)'),
  description: z.string().trim().min(1, 'יש להזין תיאור').max(2000),
  link: LinkSchema,
})

export const UpdateHoursEntrySchema = HoursEntrySchema.and(z.object({ id: z.uuid() }))

export const CampDaysSchema = z.object({
  campId: z.uuid(),
  dates: z.array(isoDate).max(31),
})

export const CreateExportSchema = z
  .object({
    staffId: z.uuid(),
    title: z.string().trim().min(1, 'יש להזין כותרת').max(200),
    start: isoDate,
    end: isoDate,
  })
  .refine((v) => v.end >= v.start, {
    message: 'תאריך הסיום לא יכול להיות לפני תאריך ההתחלה',
    path: ['end'],
  })

export type HoursEntryInput = z.input<typeof HoursEntrySchema>
export type UpdateHoursEntryInput = z.input<typeof UpdateHoursEntrySchema>
export type CreateExportInput = z.input<typeof CreateExportSchema>

export type HoursActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string }

/** All dates from start to end inclusive (YYYY-MM-DD, date-only math). */
export function datesInRange(start: string, end: string): string[] {
  const out: string[] = []
  const d = new Date(`${start}T00:00:00Z`)
  const last = new Date(`${end}T00:00:00Z`)
  while (d <= last && out.length < 366) {
    out.push(d.toISOString().slice(0, 10))
    d.setUTCDate(d.getUTCDate() + 1)
  }
  return out
}

/** "2026-12" → { start: "2026-12-01", end: "2026-12-31" } */
export function monthRange(month: string): { start: string; end: string } {
  const [y, m] = month.split('-').map(Number)
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate()
  return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` }
}

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + delta, 1))
  return d.toISOString().slice(0, 7)
}