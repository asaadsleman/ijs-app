import { Badge } from '@/components/ui/badge'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { cn } from '@/lib/utils'

// One colour per subject, used everywhere a subject is shown.
const SUBJECT_BADGE: Record<Subject, string> = {
  chemistry: 'bg-emerald-100 text-emerald-800',
  math: 'bg-sky-100 text-sky-800',
  physics: 'bg-amber-100 text-amber-900',
  cs: 'bg-violet-100 text-violet-800',
}

export function SubjectBadge({ subject, className }: { subject: Subject; className?: string }) {
  return (
    <Badge variant="secondary" className={cn(SUBJECT_BADGE[subject], className)}>
      {SUBJECT_LABEL_HE[subject]}
    </Badge>
  )
}