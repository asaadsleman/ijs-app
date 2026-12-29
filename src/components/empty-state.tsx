import { Inbox, type LucideIcon } from 'lucide-react'

export function EmptyState({ icon: Icon = Inbox, text }: { icon?: LucideIcon; text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-8 text-center text-sm text-muted-foreground">
      <Icon className="size-8 opacity-40" aria-hidden />
      <p>{text}</p>
    </div>
  )
}