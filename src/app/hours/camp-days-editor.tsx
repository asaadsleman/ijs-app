'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { setCampDays } from '@/lib/hours/actions'
import { datesInRange } from '@/lib/hours/schema'
import { formatIsoDate } from '@/lib/tasks/labels'

const WEEKDAY = new Intl.DateTimeFormat('he-IL', { weekday: 'short', timeZone: 'UTC' })

// Pick a camp, tick the days you were there, save.
export function CampDaysEditor({
  camps,
  markedByCamp,
}: {
  camps: { id: string; name: string; start: string; end: string }[]
  markedByCamp: Record<string, string[]>
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [campId, setCampId] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const camp = camps.find((c) => c.id === campId)

  const pickCamp = (id: string) => {
    setCampId(id)
    setSelected(new Set(markedByCamp[id] ?? []))
  }

  const toggle = (d: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(d)) next.delete(d)
      else next.add(d)
      return next
    })

  const save = () =>
    startTransition(async () => {
      const res = await setCampDays({ campId, dates: [...selected] })
      if (!res.ok) return void toast.error(res.error)
      toast.success('ימי המחנה נשמרו')
      router.refresh()
    })

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4 shadow-sm">
      <label className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">סימון ימי נוכחות במחנה:</span>
        <select
          className="h-8 rounded-lg border border-input bg-card px-2.5"
          value={campId}
          onChange={(e) => pickCamp(e.target.value)}
        >
          <option value="">בחירת מחנה…</option>
          {camps.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name} ({formatIsoDate(c.start)})
            </option>
          ))}
        </select>
      </label>

      {camp && (
        <>
          <div className="flex flex-wrap gap-3">
            {datesInRange(camp.start, camp.end).map((d) => (
              <label key={d} className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
                <input type="checkbox" checked={selected.has(d)} onChange={() => toggle(d)} />
                {WEEKDAY.format(new Date(`${d}T00:00:00Z`))} {formatIsoDate(d)}
              </label>
            ))}
          </div>
          <Button onClick={save} disabled={pending}>
            {pending ? 'שומר…' : 'שמירת ימי מחנה'}
          </Button>
        </>
      )}
    </div>
  )
}