'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { updateSubmission } from '@/lib/homework/actions'
import type { SubmissionRow } from '@/lib/homework/queries'
import { timestampToIsraelDate } from '@/lib/tasks/labels'

export function GradingTable({
  submissions,
  dueAt,
  today,
}: {
  submissions: SubmissionRow[]
  dueAt: string
  today: string
}) {
  if (submissions.length === 0) {
    return <p className="text-sm text-muted-foreground">אין תלמידים משויכים לשיעורי בית אלה.</p>
  }
  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[minmax(8rem,1fr)_10rem_8rem_minmax(8rem,1.5fr)_5rem] gap-2 px-3 text-xs font-medium text-muted-foreground md:grid">
        <span>תלמיד/ה</span>
        <span>הוגש</span>
        <span>ציון</span>
        <span>הערות</span>
        <span />
      </div>
      <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
        {submissions.map((s) => (
          <GradingRow key={s.id} row={s} dueAt={dueAt} today={today} />
        ))}
      </ul>
    </div>
  )
}

function GradingRow({ row, dueAt, today }: { row: SubmissionRow; dueAt: string; today: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const initial = {
    submitted: row.submitted_at !== null,
    date: row.submitted_at ? timestampToIsraelDate(row.submitted_at) : today,
    grade: row.grade_display ?? '',
    notes: row.grading_notes ?? '',
  }
  const [submitted, setSubmitted] = useState(initial.submitted)
  const [date, setDate] = useState(initial.date)
  const [grade, setGrade] = useState(initial.grade)
  const [notes, setNotes] = useState(initial.notes)

  const dirty =
    submitted !== initial.submitted ||
    (submitted && date !== initial.date) ||
    grade !== initial.grade ||
    notes !== initial.notes
  const late = submitted && date > dueAt

  const save = () =>
    startTransition(async () => {
      const res = await updateSubmission({
        id: row.id,
        submitted,
        submittedDate: submitted ? date : null,
        grade,
        notes,
      })
      if (!res.ok) return void toast.error(res.error)
      toast.success(`נשמר: ${row.student.first_name} ${row.student.last_name}`)
      router.refresh()
    })

  return (
    <li className="grid gap-2 p-3 md:grid-cols-[minmax(8rem,1fr)_10rem_8rem_minmax(8rem,1.5fr)_5rem] md:items-center">
      <div className="flex items-center gap-2">
        <span className="font-medium">
          {row.student.first_name} {row.student.last_name}
        </span>
        {!row.student.is_active && <Badge variant="secondary">לא פעיל/ה</Badge>}
      </div>
      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          aria-label="הוגש"
          checked={submitted}
          onChange={(e) => setSubmitted(e.target.checked)}
        />
        {submitted ? (
          <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-7" />
        ) : (
          <span className="text-sm text-muted-foreground">לא הוגש</span>
        )}
        {late && <Badge variant="destructive">באיחור</Badge>}
      </div>
      <Input placeholder="ציון" value={grade} onChange={(e) => setGrade(e.target.value)} className="h-7" />
      <Input placeholder="הערות" value={notes} onChange={(e) => setNotes(e.target.value)} className="h-7" />
      <Button size="sm" disabled={!dirty || pending} onClick={save}>
        {pending ? '…' : 'שמירה'}
      </Button>
    </li>
  )
}