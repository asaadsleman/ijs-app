'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { setTaskStatus, deleteTask } from '@/lib/tasks/actions'
import type { TaskStatus } from '@/lib/tasks/schema'

export function TaskStatusActions({
  taskId,
  status,
  canEdit,
  canDelete,
}: {
  taskId: string
  status: TaskStatus
  canEdit: boolean
  canDelete: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()

  const changeStatus = (next: TaskStatus, message: string) =>
    startTransition(async () => {
      const res = await setTaskStatus({ id: taskId, status: next })
      if (!res.ok) return void toast.error(res.error)
      toast.success(message)
      router.refresh()
    })

  const handleDelete = () => {
    if (!window.confirm('למחוק את המשימה? הקבצים המצורפים יישארו ב-Drive.')) return
    startTransition(async () => {
      const res = await deleteTask({ id: taskId })
      if (!res.ok) return void toast.error(res.error)
      toast.success('המשימה נמחקה')
      router.push('/tasks')
      router.refresh()
    })
  }

  return (
    <>
      {canEdit && status === 'open' && (
        <>
          <Button disabled={pending} onClick={() => changeStatus('done', 'המשימה סומנה כבוצעה')}>
            סימון כבוצעה
          </Button>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => changeStatus('cancelled', 'המשימה בוטלה')}
          >
            ביטול משימה
          </Button>
        </>
      )}
      {canEdit && status !== 'open' && (
        <Button variant="outline" disabled={pending} onClick={() => changeStatus('open', 'המשימה נפתחה מחדש')}>
          פתיחה מחדש
        </Button>
      )}
      {canDelete && (
        <Button variant="destructive" disabled={pending} onClick={handleDelete}>
          מחיקה
        </Button>
      )}
    </>
  )
}