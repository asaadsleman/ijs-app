'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Pencil, Trash2 } from 'lucide-react'
import { deleteHoursEntry } from '@/lib/hours/actions'
import type { HoursEntry } from '@/lib/hours/queries'
import { formatIsoDate } from '@/lib/tasks/labels'
import { HoursEntryForm, type LinkOption } from './hours-entry-form'

export function HoursEntriesList({
  entries,
  editable,
  linkOptions,
}: {
  entries: HoursEntry[]
  editable: boolean
  linkOptions: LinkOption[]
}) {
  const router = useRouter()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [pending, startTransition] = useTransition()

  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">אין שעות מדווחות בחודש זה.</p>
  }

  const handleDelete = (id: string) => {
    if (!window.confirm('למחוק את הרשומה?')) return
    startTransition(async () => {
      const res = await deleteHoursEntry({ id })
      if (!res.ok) return void toast.error(res.error)
      toast.success('הרשומה נמחקה')
      router.refresh()
    })
  }

  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm text-sm">
      {entries.map((e) => (
        <li key={e.id} className="p-3">
          {editingId === e.id ? (
            <HoursEntryForm
              linkOptions={linkOptions}
              defaultDate={e.entry_date}
              initial={{
                id: e.id,
                entryDate: e.entry_date,
                durationHours: e.duration_hours,
                description: e.description,
                link: e.camp
                  ? `camp:${e.camp.id}`
                  : e.task
                    ? `task:${e.task.id}`
                    : e.homework
                      ? `homework:${e.homework.id}`
                      : 'none',
              }}
              onDone={() => setEditingId(null)}
            />
          ) : (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-0.5">
                <div className="flex gap-3">
                  <span className="font-medium">{formatIsoDate(e.entry_date)}</span>
                  <span className="font-semibold text-primary">{e.duration_hours} ש׳</span>
                </div>
                <div>{e.description}</div>
                {(e.camp || e.task || e.homework) && (
                  <div className="text-xs text-muted-foreground">
                    {e.camp
                      ? `מחנה: ${e.camp.name}`
                      : e.task
                        ? `משימה: ${e.task.title}`
                        : `שיעורי בית: ${e.homework!.name}`}
                  </div>
                )}
              </div>
              {editable && (
                <div className="flex shrink-0 gap-2 text-muted-foreground">
                  <button type="button" aria-label="עריכה" onClick={() => setEditingId(e.id)} className="hover:text-foreground">
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="מחיקה"
                    disabled={pending}
                    onClick={() => handleDelete(e.id)}
                    className="hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}