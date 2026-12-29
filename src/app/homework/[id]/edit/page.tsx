import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getHomework } from '@/lib/homework/queries'
import { listCamps } from '@/lib/camps/queries'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { HomeworkForm } from '../../homework-form'

export default async function EditHomeworkPage({ params }: PageProps<'/homework/[id]/edit'>) {
  const { id } = await params
  const hw = await getHomework(id)
  if (!hw) notFound()

  const cohortYear = await getCurrentCohortYear()
  const camps = cohortYear != null ? await listCamps({ cohortYear, filter: 'all' }) : []
  const campOptions = camps.map((c) => ({ id: c.id, name: c.name }))
  if (hw.camp && !campOptions.some((c) => c.id === hw.camp!.id)) campOptions.unshift(hw.camp)

  return (
    <div dir="rtl" className="container mx-auto max-w-2xl p-6">
      <div className="mb-4">
        <Link href={`/homework/${id}`} className="text-primary hover:underline">
          → חזרה לשיעורי הבית
        </Link>
      </div>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">עריכת שיעורי בית</h1>
      <HomeworkForm
        subjects={[hw.subject]}
        camps={campOptions}
        initial={{
          id: hw.id,
          name: hw.name,
          subject: hw.subject,
          campId: hw.camp?.id ?? null,
          assignedAt: hw.assigned_at,
          dueAt: hw.due_at,
          gradingScheme: hw.grading_scheme ?? '',
        }}
      />
    </div>
  )
}