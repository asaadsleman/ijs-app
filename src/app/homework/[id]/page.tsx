import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getHomework } from '@/lib/homework/queries'
import { todayInIsrael } from '@/lib/camps/queries'
import { formatIsoDate } from '@/lib/tasks/labels'
import { SubjectBadge } from '@/components/subject-badge'
import { buttonVariants } from '@/components/ui/button'
import { GradingTable } from './grading-table'
import { DeleteHomeworkButton } from './delete-homework-button'

// RLS: only instructors of this subject (and admins) can load it, so anyone
// who reaches this page may also edit and grade.
export default async function HomeworkDetailPage({ params }: PageProps<'/homework/[id]'>) {
  const { id } = await params
  const hw = await getHomework(id)
  if (!hw) notFound()

  const today = todayInIsrael()
  const submitted = hw.submissions.filter((s) => s.submitted_at !== null).length

  return (
    <div dir="rtl" className="container mx-auto max-w-5xl p-6">
      <div className="mb-4">
        <Link href="/homework" className="text-primary hover:underline">
          → חזרה לשיעורי בית
        </Link>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold tracking-tight">{hw.name}</h1>
        <SubjectBadge subject={hw.subject} />
      </div>
      <div className="mb-4 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
        <span>ניתן: {formatIsoDate(hw.assigned_at)}</span>
        <span>להגשה עד: {formatIsoDate(hw.due_at)}</span>
        {hw.camp && <span>מחנה: {hw.camp.name}</span>}
        <span>
          הוגשו {submitted} מתוך {hw.submissions.length}
        </span>
      </div>

      <div className="mb-6 flex flex-wrap gap-2">
        <Link href={`/homework/${hw.id}/edit`} className={buttonVariants({ variant: 'outline' })}>
          עריכה
        </Link>
        <DeleteHomeworkButton id={hw.id} />
      </div>

      {hw.grading_scheme && (
        <div className="mb-6 rounded-lg bg-muted/40 p-4 text-sm">
          <div className="mb-1 font-medium">שיטת ציון</div>
          <p className="whitespace-pre-wrap">{hw.grading_scheme}</p>
        </div>
      )}

      <GradingTable submissions={hw.submissions} dueAt={hw.due_at} today={today} />
    </div>
  )
}