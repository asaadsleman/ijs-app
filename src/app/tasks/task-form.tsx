'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { SUBJECTS } from '@/lib/staff/schema'
import { createTask, updateTask } from '@/lib/tasks/actions'

export type TaskFormInitial = {
  id?: string
  title: string
  description: string
  campId: string | null
  subject: Subject | null
  startDate: string
  dueDate: string
  reminderDate: string | null
  assigneeIds: string[]
}

const selectClass = 'h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm'

export function TaskForm({
  initial,
  camps,
  staff,
}: {
  initial: TaskFormInitial
  camps: { id: string; name: string }[]
  staff: { id: string; full_name: string }[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [f, setF] = useState(initial)
  const set = <K extends keyof TaskFormInitial>(k: K, v: TaskFormInitial[K]) =>
    setF((prev) => ({ ...prev, [k]: v }))

  const toggleAssignee = (id: string) =>
    set(
      'assigneeIds',
      f.assigneeIds.includes(id) ? f.assigneeIds.filter((x) => x !== id) : [...f.assigneeIds, id]
    )

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const fields = {
      title: f.title,
      description: f.description,
      campId: f.campId,
      subject: f.subject,
      startDate: f.startDate,
      dueDate: f.dueDate,
      reminderDate: f.reminderDate || null,
      assigneeIds: f.assigneeIds,
    }
    startTransition(async () => {
      if (initial.id) {
        const res = await updateTask({ ...fields, id: initial.id })
        if (!res.ok) return setError(res.error)
        toast.success('המשימה עודכנה')
        router.push(`/tasks/${initial.id}`)
      } else {
        const res = await createTask(fields)
        if (!res.ok) return setError(res.error)
        toast.success('המשימה נוצרה')
        router.push(`/tasks/${res.id}`)
      }
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="title">כותרת</Label>
        <Input id="title" required value={f.title} onChange={(e) => set('title', e.target.value)} />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="description">תיאור (אופציונלי)</Label>
        <Textarea
          id="description"
          rows={4}
          value={f.description}
          onChange={(e) => set('description', e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="camp">מחנה (אופציונלי)</Label>
          <select
            id="camp"
            className={selectClass}
            value={f.campId ?? ''}
            onChange={(e) => set('campId', e.target.value || null)}
          >
            <option value="">ללא</option>
            {camps.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="subject">מקצוע (אופציונלי)</Label>
          <select
            id="subject"
            className={selectClass}
            value={f.subject ?? ''}
            onChange={(e) => set('subject', (e.target.value || null) as Subject | null)}
          >
            <option value="">כללי (גלוי לכל הצוות)</option>
            {SUBJECTS.map((s) => (
              <option key={s} value={s}>
                {SUBJECT_LABEL_HE[s]}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="startDate">תאריך התחלה</Label>
          <Input
            id="startDate"
            type="date"
            required
            value={f.startDate}
            onChange={(e) => set('startDate', e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dueDate">תאריך יעד</Label>
          <Input
            id="dueDate"
            type="date"
            required
            value={f.dueDate}
            onChange={(e) => set('dueDate', e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="reminderDate">תזכורת (אופציונלי)</Label>
          <Input
            id="reminderDate"
            type="date"
            value={f.reminderDate ?? ''}
            onChange={(e) => set('reminderDate', e.target.value || null)}
          />
        </div>
      </div>
      <p className="-mt-3 text-xs text-muted-foreground">
        התזכורת מופיעה בדף הבית מהתאריך שנבחר (מ-08:00) ועד שהמשימה נסגרת.
      </p>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">אחראים</legend>
        <div className="grid gap-1 sm:grid-cols-2">
          {staff.map((s) => (
            <label key={s.id} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={f.assigneeIds.includes(s.id)}
                onChange={() => toggleAssignee(s.id)}
              />
              {s.full_name}
            </label>
          ))}
        </div>
      </fieldset>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? 'שומר…' : initial.id ? 'שמירה' : 'יצירת משימה'}
      </Button>
    </form>
  )
}