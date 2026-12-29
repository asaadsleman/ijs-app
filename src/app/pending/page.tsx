import SignOutButton from '../sign-out-button'

// Shown by the proxy to signed-in, active staff who have no role yet
// (not admin and no instructor_subject).
export default function PendingRolePage() {
  return (
    <div dir="rtl" className="flex min-h-screen items-center justify-center p-6">
      <div className="max-w-md space-y-4 text-center">
        <h1 className="text-3xl font-bold tracking-tight">החשבון ממתין להגדרת תפקיד</h1>
        <p className="text-muted-foreground">
          עדיין לא הוגדר לך תפקיד במערכת. יש לפנות למנהל/ת התכנית כדי להשלים את ההגדרה.
        </p>
        <SignOutButton label="התנתקות" />
      </div>
    </div>
  )
}