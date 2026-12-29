import Link from 'next/link'
import { listStaff } from '@/lib/staff/queries'
import { SubjectBadge } from '@/components/subject-badge'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export default async function AdminStaffPage() {
  const staff = await listStaff()

  return (
    <div dir="rtl" className="container mx-auto p-6">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-3xl font-bold tracking-tight">ניהול צוות</h1>
        <Link href="/admin/staff/new" className={buttonVariants()}>
          הוספת איש צוות
        </Link>
      </div>

      {staff.length === 0 ? (
        <p className="text-muted-foreground">אין אנשי צוות במערכת.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
        <Table>
          <TableHeader className="bg-muted/60 [&_th]:px-4">
            <TableRow>
              <TableHead className="text-right">שם</TableHead>
              <TableHead className="text-right">מייל התחברות</TableHead>
              <TableHead className="text-right">תפקיד</TableHead>
              <TableHead className="text-right">סטטוס</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {staff.map((s) => {
              const hasRole = s.is_admin || s.instructor_subject !== null
              return (
                <TableRow
                  key={s.id}
                  className={`group hover:bg-primary/5 ${s.is_active ? '' : 'opacity-60'}`}
                >
                  {/* Every cell links to the same page, so the whole row is clickable. */}
                  {[
                    <span key="name" className="font-semibold group-hover:text-primary">{s.full_name}</span>,
                    <span key="email" dir="ltr">{s.login_email}</span>,
                    <span key="role" className="flex gap-1">
                      {s.is_admin && <Badge>מנהל/ת</Badge>}
                      {s.instructor_subject && <SubjectBadge subject={s.instructor_subject} />}
                      {!hasRole && <Badge variant="destructive">ללא תפקיד</Badge>}
                    </span>,
                    s.is_active ? 'פעיל' : 'לא פעיל',
                  ].map((cell, i) => (
                    <TableCell key={i} className="p-0">
                      <Link
                        href={`/admin/staff/${s.id}`}
                        tabIndex={i === 0 ? undefined : -1}
                        className="flex h-12 items-center px-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                      >
                        {cell}
                      </Link>
                    </TableCell>
                  ))}
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
        </div>
      )}
    </div>
  )
}