import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listCamps, todayInIsrael } from '@/lib/camps/queries'
import { getCurrentCohortYear } from '@/lib/students/queries'
import { listAssignableStaff } from '@/lib/tasks/queries'
import { TaskForm } from '../task-form'

export default async function NewTaskPage({ searchParams }: PageProps<'/tasks/new'>) {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')
  const params = await searchParams

  const cohortYear = await getCurrentCohortYear()
  const [camps, staff] = await Promise.all([
    cohortYear != null ? listCamps({ cohortYear, filter: 'all' }) : Promise.resolve([]),
    listAssignableStaff(),
  ])

  const campParam = typeof params.camp === 'string' ? params.camp : null
  const campId = camps.some((c) => c.id === campParam) ? campParam : null
  const today = todayInIsrael()

  return (
    <div dir="rtl" className="container mx-auto max-w-2xl p-6">
      <div className="mb-4">
        <Link href="/tasks" className="text-primary hover:underline">
          → חזרה למשימות
        </Link>
      </div>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">משימה חדשה</h1>
      <TaskForm
        camps={camps.map((c) => ({ id: c.id, name: c.name }))}
        staff={staff}
        initial={{
          title: '',
          description: '',
          campId,
          subject: null,
          startDate: today,
          dueDate: today,
          reminderDate: null,
          assigneeIds: [me.id],
        }}
      />
    </div>
  )
}