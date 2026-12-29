import Link from 'next/link'
import { Atom, KeyRound } from 'lucide-react'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { NavLinks } from './nav-links'
import SignOutButton from './sign-out-button'

// Top navigation for signed-in staff with a role. Renders nothing on
// /login, /pending, or for inactive accounts.
export async function SiteNav() {
  const me = await getCurrentStaff()
  if (!me || !me.isActive || (!me.isAdmin && !me.instructorSubject)) return null

  return (
    <header dir="rtl" className="sticky top-0 z-40 border-b bg-card/95 shadow-xs backdrop-blur">
      <nav className="container mx-auto flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-2.5 text-sm">
        <Link href="/" className="flex items-center gap-2 text-base font-bold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Atom className="size-5" aria-hidden />
          </span>
          IJST
        </Link>
        <NavLinks isAdmin={me.isAdmin} />
        <div className="ms-auto flex items-center gap-3">
          <span className="hidden text-muted-foreground sm:inline">{me.fullName}</span>
          <Link
            href="/account/password"
            title="החלפת סיסמה"
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
          >
            <KeyRound className="size-4" aria-hidden />
            <span className="sr-only xl:not-sr-only">החלפת סיסמה</span>
          </Link>
          <SignOutButton label="התנתקות" />
        </div>
      </nav>
    </header>
  )
}