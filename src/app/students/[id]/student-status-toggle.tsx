'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { setStudentActive } from '@/lib/students/actions'

export function StudentStatusToggle({
  studentId,
  isActive,
}: {
  studentId: string
  isActive: boolean
}) {
  const [pending, startTransition] = useTransition()

  const handleClick = () => {
    const message = isActive
      ? 'להשבית את התלמיד/ה? ההערות וההיסטוריה יישמרו.'
      : 'להחזיר את התלמיד/ה למצב פעיל?'
    if (!window.confirm(message)) return

    startTransition(async () => {
      const result = await setStudentActive({ studentId, isActive: !isActive })
      if (!result.ok) {
        toast.error(result.error)
        return
      }
      toast.success(isActive ? 'התלמיד/ה הושבת/ה' : 'התלמיד/ה הוחזר/ה למצב פעיל')
    })
  }

  return (
    <Button
      variant={isActive ? 'destructive' : 'outline'}
      onClick={handleClick}
      disabled={pending}
    >
      {isActive ? 'השבתת תלמיד/ה' : 'החזרה למצב פעיל'}
    </Button>
  )
}