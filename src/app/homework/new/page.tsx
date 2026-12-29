import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listCamps, todayInIsrael } from '@/lib/camps/queries'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { SUBJECTS } from '@/lib/staff/schema'
import type { Subject } from '@/lib/students/labels'
import { HomeworkForm } from '../homework-form'

export default async function NewHomeworkPage() {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')

  const subjects: Subject[] = me.isAdmin ? [...SUBJECTS] : me.instructorSubject ? [me.instructorSubject] : []
  const cohortYear = await getCurrentCohortYear()
  const camps = cohortYear != null ? await listCamps({ cohortYear, filter: 'all' }) : []
  const today = todayInIsrael()

  return (
    <div dir="rtl" className="container mx-auto max-w-2xl p-6">
      <div className="mb-4">
        <Link href="/homework" className="text-primary hover:underline">
          → חזרה לשיעורי בית
        </Link>
      </div>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">שיעורי בית חדשים</h1>
      {subjects.length === 0 ? (
        <p className="text-muted-foreground">רק מדריכים ומנהלים יכולים ליצור שיעורי בית.</p>
      ) : (
        <HomeworkForm
          subjects={subjects}
          camps={camps.map((c) => ({ id: c.id, name: c.name }))}
          initial={{
            name: '',
            subject: subjects.length === 1 ? subjects[0] : null,
            campId: null,
            assignedAt: today,
            dueAt: today,
            gradingScheme: '',
          }}
        />
      )}
    </div>
  )
}