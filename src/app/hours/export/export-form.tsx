'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createHoursExport } from '@/lib/hours/actions'

export function ExportForm({
  staff,
  defaultStaffId,
  defaultStart,
  defaultEnd,
}: {
  staff: { id: string; full_name: string }[] // empty for non-admins
  defaultStaffId: string
  defaultStart: string
  defaultEnd: string
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [staffId, setStaffId] = useState(defaultStaffId)
  const [title, setTitle] = useState('')
  const [start, setStart] = useState(defaultStart)
  const [end, setEnd] = useState(defaultEnd)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    startTransition(async () => {
      const res = await createHoursExport({ staffId, title, start, end })
      if (!res.ok) return setError(res.error)
      const dl = await downloadExport(res.id)
      if (!dl.ok) {
        setError(dl.error)
      } else {
        toast.success('הדוח הופק')
        setTitle('')
      }
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 rounded-xl border bg-card p-4 shadow-sm">
      {staff.length > 0 && (
        <div className="space-y-1.5">
          <Label htmlFor="staff">איש צוות</Label>
          <select
            id="staff"
            className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
            value={staffId}
            onChange={(e) => setStaffId(e.target.value)}
          >
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.full_name}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="title">כותרת הדוח</Label>
        <Input
          id="title"
          required
          placeholder="למשל: דצמבר 2026"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="start">מתאריך</Label>
          <Input id="start" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="end">עד תאריך</Label>
          <Input id="end" type="date" required value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? 'מפיק…' : 'הפקה והורדה'}
      </Button>
    </form>
  )
}

// Fetch the file first so a failure shows as an error message instead of
// navigating the page to a JSON error.
export async function downloadExport(
  id: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const res = await fetch(`/api/hours-exports/${id}`)
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null
    return { ok: false, error: body?.error ?? `ההורדה נכשלה (${res.status})` }
  }
  const disposition = res.headers.get('content-disposition') ?? ''
  const match = /filename\*=UTF-8''([^;]+)/.exec(disposition)
  const filename = match ? decodeURIComponent(match[1]) : 'hours.xlsx'

  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return { ok: true }
}