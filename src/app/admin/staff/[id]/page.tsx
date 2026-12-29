import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getStaffMember } from '@/lib/staff/queries'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { StaffForm } from '../staff-form'

export default async function EditStaffPage({ params }: PageProps<'/admin/staff/[id]'>) {
  const { id } = await params
  const [member, me] = await Promise.all([getStaffMember(id), getCurrentStaff()])
  if (!member) notFound()

  return (
    <div dir="rtl" className="container mx-auto max-w-xl p-6">
      <div className="mb-4">
        <Link href="/admin/staff" className="text-primary hover:underline">
          → חזרה לרשימת הצוות
        </Link>
      </div>
      <h1 className="mb-6 text-3xl font-bold tracking-tight">{member.full_name}</h1>
      <StaffForm
        mode="edit"
        isSelf={me?.id === member.id}
        initial={{
          id: member.id,
          loginEmail: member.login_email,
          fullName: member.full_name,
          googleEmail: member.google_email ?? '',
          isAdmin: member.is_admin,
          instructorSubject: member.instructor_subject,
          isActive: member.is_active,
        }}
      />
    </div>
  )
}