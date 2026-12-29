'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createHoursEntry, updateHoursEntry } from '@/lib/hours/actions'

export type LinkOption = { value: string; label: string }

export function HoursEntryForm({
  linkOptions,
  defaultDate,
  initial,
  onDone,
}: {
  linkOptions: LinkOption[]
  defaultDate: string
  initial?: { id: string; entryDate: string; durationHours: number; description: string; link: string }
  onDone?: () => void
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [entryDate, setEntryDate] = useState(initial?.entryDate ?? defaultDate)
  const [hours, setHours] = useState(initial ? String(initial.durationHours) : '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [link, setLink] = useState(initial?.link ?? 'none')

  // Keep the current link selectable even if it's no longer in the options.
  const options =
    link !== 'none' && !linkOptions.some((o) => o.value === link)
      ? [{ value: link, label: 'קישור קיים' }, ...linkOptions]
      : linkOptions

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const fields = { entryDate, durationHours: Number(hours), description, link }
    startTransition(async () => {
      const res = initial
        ? await updateHoursEntry({ ...fields, id: initial.id })
        : await createHoursEntry(fields)
      if (!res.ok) return setError(res.error)
      toast.success(initial ? 'הרשומה עודכנה' : 'השעות נוספו')
      if (!initial) {
        setHours('')
        setDescription('')
        setLink('none')
      }
      onDone?.()
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
        <div className="space-y-1.5">
          <Label htmlFor={`date-${initial?.id ?? 'new'}`}>תאריך</Label>
          <Input
            id={`date-${initial?.id ?? 'new'}`}
            type="date"
            required
            value={entryDate}
            onChange={(e) => setEntryDate(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`hours-${initial?.id ?? 'new'}`}>שעות</Label>
          <Input
            id={`hours-${initial?.id ?? 'new'}`}
            type="number"
            inputMode="decimal"
            step="0.25"
            min="0.25"
            max="24"
            required
            dir="ltr"
            value={hours}
            onChange={(e) => setHours(e.target.value)}
          />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`desc-${initial?.id ?? 'new'}`}>תיאור</Label>
        <Input
          id={`desc-${initial?.id ?? 'new'}`}
          required
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`link-${initial?.id ?? 'new'}`}>קשור ל (אופציונלי)</Label>
        <select
          id={`link-${initial?.id ?? 'new'}`}
          className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
          value={link}
          onChange={(e) => setLink(e.target.value)}
        >
          <option value="none">ללא</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? 'שומר…' : initial ? 'שמירה' : 'הוספה'}
        </Button>
        {onDone && (
          <Button type="button" variant="outline" onClick={onDone}>
            ביטול
          </Button>
        )}
      </div>
    </form>
  )
}