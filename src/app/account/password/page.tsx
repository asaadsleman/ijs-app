import { createClient } from '@/lib/supabase/server'
import { ChangePasswordForm } from './change-password-form'

export default async function ChangePasswordPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const forced = user?.app_metadata?.must_change_password === true

  return (
    <div dir="rtl" className="container mx-auto max-w-md p-6">
      <h1 className="mb-2 text-3xl font-bold tracking-tight">
        {forced ? 'בחירת סיסמה חדשה' : 'החלפת סיסמה'}
      </h1>
      {forced && (
        <p className="mb-6 text-sm text-muted-foreground">
          נכנסת עם סיסמה זמנית. יש לבחור סיסמה אישית כדי להמשיך.
        </p>
      )}
      <ChangePasswordForm />
    </div>
  )
}