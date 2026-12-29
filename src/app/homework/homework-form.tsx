'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { createHomework, updateHomework } from '@/lib/homework/actions'

const selectClass = 'h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm'

export type HomeworkFormInitial = {
  id?: string
  name: string
  subject: Subject | null
  campId: string | null
  assignedAt: string
  dueAt: string
  gradingScheme: string
}

export function HomeworkForm({
  initial,
  subjects,
  camps,
}: {
  initial: HomeworkFormInitial
  subjects: Subject[] // subjects this user may create homework for
  camps: { id: string; name: string }[]
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [f, setF] = useState(initial)
  const set = <K extends keyof HomeworkFormInitial>(k: K, v: HomeworkFormInitial[K]) =>
    setF((p) => ({ ...p, [k]: v }))

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const fields = {
      name: f.name,
      campId: f.campId,
      assignedAt: f.assignedAt,
      dueAt: f.dueAt,
      gradingScheme: f.gradingScheme,
    }
    startTransition(async () => {
      if (initial.id) {
        const res = await updateHomework({ ...fields, id: initial.id })
        if (!res.ok) return setError(res.error)
        toast.success('שיעורי הבית עודכנו')
        router.push(`/homework/${initial.id}`)
      } else {
        if (!f.subject) return setError('יש לבחור מקצוע')
        const res = await createHomework({ ...fields, subject: f.subject })
        if (!res.ok) return setError(res.error)
        toast.success(`שיעורי הבית נוצרו עבור ${res.rows} תלמידים`)
        router.push(`/homework/${res.id}`)
      }
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="name">שם</Label>
        <Input id="name" required value={f.name} onChange={(e) => set('name', e.target.value)} />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="subject">מקצוע</Label>
          {initial.id ? (
            <Input id="subject" disabled value={f.subject ? SUBJECT_LABEL_HE[f.subject] : ''} />
          ) : (
            <select
              id="subject"
              className={selectClass}
              required
              value={f.subject ?? ''}
              onChange={(e) => set('subject', (e.target.value || null) as Subject | null)}
            >
              {subjects.length > 1 && <option value="">בחירה…</option>}
              {subjects.map((s) => (
                <option key={s} value={s}>
                  {SUBJECT_LABEL_HE[s]}
                </option>
              ))}
            </select>
          )}
        </div>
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
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="assignedAt">תאריך נתינה</Label>
          <Input
            id="assignedAt"
            type="date"
            required
            value={f.assignedAt}
            onChange={(e) => set('assignedAt', e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="dueAt">תאריך הגשה</Label>
          <Input id="dueAt" type="date" required value={f.dueAt} onChange={(e) => set('dueAt', e.target.value)} />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="gradingScheme">שיטת ציון (אופציונלי)</Label>
        <Textarea
          id="gradingScheme"
          rows={3}
          value={f.gradingScheme}
          onChange={(e) => set('gradingScheme', e.target.value)}
        />
      </div>

      {!initial.id && (
        <p className="text-xs text-muted-foreground">
          בשמירה תיווצר שורת הגשה לכל תלמיד/ה פעיל/ה במחזור הנוכחי שלומד/ת את המקצוע. הקבצים עצמם נשארים ב-Moodle.
        </p>
      )}
      {initial.id && (
        <p className="text-xs text-muted-foreground">המקצוע לא ניתן לשינוי אחרי היצירה.</p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>
        {pending ? 'שומר…' : initial.id ? 'שמירה' : 'יצירה'}
      </Button>
    </form>
  )
}