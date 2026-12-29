import type { TaskStatus } from './schema'

export const TASK_STATUS_LABEL_HE: Record<TaskStatus, string> = {
  open: 'פתוחה',
  done: 'בוצעה',
  cancelled: 'בוטלה',
}

// notify_at is a timestamptz; the UI works in whole days. Reminders fire at
// 08:00 Israel time on the chosen date.
export function reminderDateToTimestamp(date: string): string {
  return israelDateAtHour(date, 8)
}

/** ISO timestamp for `hour`:00 Israel time on `date` (YYYY-MM-DD), DST-aware. */
export function israelDateAtHour(date: string, hour: number): string {
  // Asia/Jerusalem is UTC+2 or +3; find the offset for that calendar day.
  const probe = new Date(`${date}T12:00:00Z`)
  const offset = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Jerusalem',
    timeZoneName: 'longOffset',
  })
    .formatToParts(probe)
    .find((p) => p.type === 'timeZoneName')
    ?.value.replace('GMT', '') || '+02:00'
  return new Date(`${date}T${String(hour).padStart(2, '0')}:00:00${offset}`).toISOString()
}

export function timestampToIsraelDate(ts: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts))
}

export function formatIsoDate(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}