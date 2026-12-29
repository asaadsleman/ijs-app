'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { BookOpen, Clock, ListTodo, Tent, UserCog, Users } from 'lucide-react'
import { cn } from '@/lib/utils'

const LINKS = [
  { href: '/students', label: 'תלמידים', icon: Users },
  { href: '/camps', label: 'מחנות', icon: Tent },
  { href: '/tasks', label: 'משימות', icon: ListTodo },
  { href: '/homework', label: 'שיעורי בית', icon: BookOpen },
  { href: '/hours', label: 'שעות', icon: Clock },
]
const ADMIN_LINK = { href: '/admin/staff', label: 'ניהול צוות', icon: UserCog }

export function NavLinks({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname()
  const links = isAdmin ? [...LINKS, ADMIN_LINK] : LINKS

  return (
    <div className="order-last flex w-full gap-1 overflow-x-auto lg:order-none lg:w-auto">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`)
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 font-medium transition-colors',
              active
                ? 'bg-primary/10 text-primary'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        )
      })}
    </div>
  )
}