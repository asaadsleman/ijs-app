'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { deleteHomework } from '@/lib/homework/actions'

export function DeleteHomeworkButton({ id }: { id: string }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  return (
    <Button
      variant="destructive"
      disabled={pending}
      onClick={() => {
        if (!window.confirm('למחוק את שיעורי הבית? הציונים יישמרו במסד הנתונים אך לא יוצגו.')) return
        startTransition(async () => {
          const res = await deleteHomework({ id })
          if (!res.ok) return void toast.error(res.error)
          toast.success('שיעורי הבית נמחקו')
          router.push('/homework')
          router.refresh()
        })
      }}
    >
      מחיקה
    </Button>
  )
}