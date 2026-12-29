import { daysBetween } from '@/lib/dashboard/queries'

// All dates are YYYY-MM-DD. Used by the dashboard and the camps list.
export function countdownLabel(today: string, start: string, end: string): string {
  if (start <= today && today <= end) return 'מתקיים עכשיו'
  const days = daysBetween(today, start)
  if (days === 1) return 'מחר'
  if (days <= 7) return `בעוד ${days} ימים`
  if (days < 14) return 'בשבוע הבא'
  return `בעוד ${days} ימים`
}