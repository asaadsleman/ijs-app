import Link from 'next/link'
import { StaffForm } from '../staff-form'

export default function NewStaffPage() {
  return (
    <div dir="rtl" className="container mx-auto max-w-xl p-6">
      <div className="mb-4">
        <Link href="/admin/staff" className="text-primary hover:underline">
          → חזרה לרשימת הצוות
        </Link>
      </div>
      <h1 className="mb-2 text-3xl font-bold tracking-tight">הוספת איש צוות</h1>
      <p className="mb-6 text-sm text-muted-foreground">
        לא נשלח מייל. לאחר השמירה יש להעביר לאיש הצוות את כתובת המייל ואת הסיסמה הזמנית; בכניסה הראשונה תתבקש סיסמה חדשה.
      </p>
      <StaffForm mode="create" />
    </div>
  )
}