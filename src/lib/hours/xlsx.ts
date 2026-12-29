// Builds the hours report workbook (DECISIONS §8.7): summary, hours worked,
// camp days present. Right-to-left, Hebrew headers. Server-only.
import * as XLSX from 'xlsx'
import type { HoursEntry, CampDay } from './queries'

function ddmmyyyy(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function buildHoursWorkbook(opts: {
  title: string
  staffName: string
  start: string
  end: string
  entries: HoursEntry[]
  campDays: CampDay[]
  generatedAt: Date
}): Buffer {
  const totalHours =
    Math.round(opts.entries.reduce((s, e) => s + Number(e.duration_hours), 0) * 100) / 100

  const generated = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(opts.generatedAt)

  const summary = XLSX.utils.aoa_to_sheet([
    ['דוח שעות', opts.title],
    ['שם', opts.staffName],
    ['תקופה', `${ddmmyyyy(opts.start)} – ${ddmmyyyy(opts.end)}`],
    ['סה״כ שעות', totalHours],
    ['סה״כ ימי מחנה', opts.campDays.length],
    ['הופק', generated],
  ])
  summary['!cols'] = [{ wch: 16 }, { wch: 40 }]

  const hours = XLSX.utils.aoa_to_sheet([
    ['תאריך', 'שעות', 'תיאור', 'קשור ל'],
    ...opts.entries.map((e) => [
      ddmmyyyy(e.entry_date),
      Number(e.duration_hours),
      e.description,
      e.camp
        ? `מחנה: ${e.camp.name}`
        : e.task
          ? `משימה: ${e.task.title}`
          : e.homework
            ? `שיעורי בית: ${e.homework.name}`
            : '',
    ]),
    [],
    ['סה״כ', totalHours],
  ])
  hours['!cols'] = [{ wch: 12 }, { wch: 8 }, { wch: 60 }, { wch: 30 }]

  const days = XLSX.utils.aoa_to_sheet([
    ['תאריך', 'מחנה', 'הערות'],
    ...opts.campDays.map((d) => [ddmmyyyy(d.attendance_date), d.camp.name, d.notes ?? '']),
    [],
    ['סה״כ ימים', opts.campDays.length],
  ])
  days['!cols'] = [{ wch: 12 }, { wch: 40 }, { wch: 40 }]

  const wb = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(wb, summary, 'סיכום')
  XLSX.utils.book_append_sheet(wb, hours, 'שעות עבודה')
  XLSX.utils.book_append_sheet(wb, days, 'ימי מחנה')
  wb.Workbook = { ...(wb.Workbook ?? {}), Views: [{ RTL: true }] }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer
}