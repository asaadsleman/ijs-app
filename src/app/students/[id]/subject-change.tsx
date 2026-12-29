'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { SUBJECTS } from '@/lib/staff/schema'
import { changeStudentSubjects } from '@/lib/homework/actions'

const selectClass = 'h-8 rounded-lg border border-input bg-card px-2.5 text-sm'

// Admin only. Adds rows for the new subjects' open homework (DECISIONS §8.6).
export function SubjectChange({
  studentId,
  subjectA,
  subjectB,
}: {
  studentId: string
  subjectA: Subject
  subjectB: Subject
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [a, setA] = useState<Subject>(subjectA)
  const [b, setB] = useState<Subject>(subjectB)
  const [pending, startTransition] = useTransition()

  if (!open) {
    return (
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        שינוי מקצועות
      </Button>
    )
  }

  const save = () => {
    if (a === b) return void toast.error('שני המקצועות חייבים להיות שונים')
    if (!window.confirm('לשנות את המקצועות? שיעורי בית פתוחים של המקצוע החדש יתווספו; היסטוריה קיימת נשמרת.')) return
    startTransition(async () => {
      const res = await changeStudentSubjects({ studentId, subjectA: a, subjectB: b })
      if (!res.ok) return void toast.error(res.error)
      toast.success(
        res.backfilled > 0 ? `המקצועות עודכנו; נוספו ${res.backfilled} שיעורי בית פתוחים` : 'המקצועות עודכנו'
      )
      setOpen(false)
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
      <label className="flex items-center gap-1">
        מקצוע A
        <select className={selectClass} value={a} onChange={(e) => setA(e.target.value as Subject)}>
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>
              {SUBJECT_LABEL_HE[s]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1">
        מקצוע B
        <select className={selectClass} value={b} onChange={(e) => setB(e.target.value as Subject)}>
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>
              {SUBJECT_LABEL_HE[s]}
            </option>
          ))}
        </select>
      </label>
      <Button size="sm" disabled={pending || (a === subjectA && b === subjectB)} onClick={save}>
        {pending ? 'שומר…' : 'שמירה'}
      </Button>
      <Button size="sm" variant="outline" onClick={() => setOpen(false)}>
        ביטול
      </Button>
    </div>
  )
}