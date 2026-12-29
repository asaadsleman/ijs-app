import { format } from 'date-fns'
import { he } from 'date-fns/locale'
import { getNotesForStudent } from '@/lib/notes/queries'
import { NotebookPen } from 'lucide-react'
import { EmptyState } from '@/components/empty-state'
import { SubjectBadge } from '@/components/subject-badge'

export async function StudentNotesHistory({ studentId }: { studentId: string }) {
  const notes = await getNotesForStudent(studentId)

  return (
    <section className="space-y-3" dir="rtl">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <NotebookPen className="size-5 text-primary" aria-hidden />
        הערות מקמפים
      </h2>
      {notes.length === 0 ? (
        <EmptyState icon={NotebookPen} text="אין הערות" />
      ) : (
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="rounded-xl border bg-card p-3 shadow-sm">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{n.campName}</span>
                <SubjectBadge subject={n.subject} />
                {n.campStartDate && (
                  <span className="text-muted-foreground">
                    {format(new Date(n.campStartDate), 'MMMM yyyy', { locale: he })}
                  </span>
                )}
              </div>
              <p className="mt-2 whitespace-pre-wrap wrap-break-words text-sm">
                {n.body}
              </p>
              {n.authorName && (
                <p className="mt-1 text-xs text-muted-foreground">— {n.authorName}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}