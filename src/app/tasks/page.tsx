import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { listTasks, type TaskView } from '@/lib/tasks/queries'
import { todayInIsrael } from '@/lib/camps/queries'
import { buttonVariants } from '@/components/ui/button'
import { TaskList } from './task-list'

const VIEWS: { key: TaskView; label: string; empty: string }[] = [
  { key: 'mine', label: 'המשימות שלי', empty: 'אין משימות פתוחות שמוקצות לך.' },
  { key: 'all', label: 'כל המשימות הפתוחות', empty: 'אין משימות פתוחות.' },
  { key: 'done', label: 'בוצעו / בוטלו', empty: 'אין משימות שהסתיימו.' },
]

export default async function TasksPage({ searchParams }: PageProps<'/tasks'>) {
  const me = await getCurrentStaff()
  if (!me) redirect('/login')

  const params = await searchParams
  const view = (VIEWS.find((v) => v.key === params.view)?.key ?? 'mine') as TaskView
  const tasks = await listTasks({ view, staffId: me.id })
  const current = VIEWS.find((v) => v.key === view)!

  return (
    <div dir="rtl" className="container mx-auto max-w-4xl p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">משימות</h1>
        <Link href="/tasks/new" className={buttonVariants()}>
          משימה חדשה
        </Link>
      </div>

      <nav className="mb-4 flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link
            key={v.key}
            href={v.key === 'mine' ? '/tasks' : `/tasks?view=${v.key}`}
            className={buttonVariants({ variant: v.key === view ? 'default' : 'outline', size: 'sm' })}
          >
            {v.label}
          </Link>
        ))}
      </nav>

      <TaskList tasks={tasks} today={todayInIsrael()} empty={current.empty} />
    </div>
  )
}