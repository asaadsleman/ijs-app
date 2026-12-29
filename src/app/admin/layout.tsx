import { redirect } from 'next/navigation'
import { getCurrentStaff } from '@/lib/auth/current-staff'

// Second line of defence behind the proxy check: every /admin page is
// admin-only. Server actions re-check on their own.
export default async function AdminLayout({ children }: LayoutProps<'/admin'>) {
  const me = await getCurrentStaff()
  if (!me || !me.isActive || !me.isAdmin) redirect('/')
  return <>{children}</>
}