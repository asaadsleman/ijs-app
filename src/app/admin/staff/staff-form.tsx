'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { SUBJECT_LABEL_HE, type Subject } from '@/lib/students/labels'
import { SUBJECTS } from '@/lib/staff/schema'
import { createStaff, updateStaff } from '@/lib/staff/actions'

type Initial = {
  id: string
  loginEmail: string
  fullName: string
  googleEmail: string
  isAdmin: boolean
  instructorSubject: Subject | null
  isActive: boolean
}

type Props =
  | { mode: 'create'; initial?: undefined; isSelf?: undefined }
  | { mode: 'edit'; initial: Initial; isSelf: boolean }

export function StaffForm({ mode, initial, isSelf = false }: Props) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  const [loginEmail, setLoginEmail] = useState(initial?.loginEmail ?? '')
  const [fullName, setFullName] = useState(initial?.fullName ?? '')
  const [googleEmail, setGoogleEmail] = useState(initial?.googleEmail ?? '')
  const [isAdmin, setIsAdmin] = useState(initial?.isAdmin ?? false)
  const [subject, setSubject] = useState<Subject | ''>(initial?.instructorSubject ?? '')
  const [isActive, setIsActive] = useState(initial?.isActive ?? true)
  const [tempPassword, setTempPassword] = useState('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    const fields = {
      fullName,
      googleEmail,
      isAdmin,
      instructorSubject: subject === '' ? null : subject,
      isActive,
    }
    startTransition(async () => {
      const result =
        mode === 'create'
          ? await createStaff({ ...fields, loginEmail, tempPassword })
          : await updateStaff({ ...fields, id: initial.id, tempPassword })
      if (!result.ok) {
        setError(result.error)
        return
      }
      toast.success(mode === 'create' ? 'איש הצוות נוסף' : 'השינויים נשמרו')
      if (tempPassword) {
        toast.info('יש להעביר את הסיסמה הזמנית לאיש הצוות. בכניסה הראשונה תתבקש/י סיסמה חדשה.', {
          duration: 10000,
        })
      }
      router.push('/admin/staff')
      router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="loginEmail">מייל התחברות</Label>
        <Input
          id="loginEmail"
          type="email"
          dir="ltr"
          required
          value={loginEmail}
          onChange={(e) => setLoginEmail(e.target.value)}
          disabled={mode === 'edit'}
        />
        {mode === 'edit' && (
          <p className="text-xs text-muted-foreground">לא ניתן לשנות את מייל ההתחברות מכאן.</p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="fullName">שם מלא</Label>
        <Input
          id="fullName"
          required
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="tempPassword">
          {mode === 'create' ? 'סיסמה זמנית' : 'איפוס סיסמה (אופציונלי)'}
        </Label>
        <div className="flex gap-2">
          <Input
            id="tempPassword"
            type="text"
            dir="ltr"
            autoComplete="off"
            required={mode === 'create'}
            minLength={8}
            value={tempPassword}
            onChange={(e) => setTempPassword(e.target.value)}
          />
          <Button type="button" variant="outline" onClick={() => setTempPassword(generatePassword())}>
            יצירה
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">
          {mode === 'create'
            ? 'לפחות 8 תווים. יש להעביר לאיש הצוות (למשל בוואטסאפ); בכניסה הראשונה תתבקש סיסמה חדשה.'
            : 'השאירו ריק כדי לא לשנות. סיסמה חדשה כאן מחייבת את איש הצוות לבחור סיסמה משלו בכניסה הבאה.'}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="googleEmail">מייל Google לשיתוף תיקיות (אופציונלי)</Label>
        <Input
          id="googleEmail"
          type="email"
          dir="ltr"
          value={googleEmail}
          onChange={(e) => setGoogleEmail(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">אם ריק, ישמש מייל ההתחברות.</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="subject">מקצוע הוראה</Label>
        <select
          id="subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value as Subject | '')}
          className="h-8 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
        >
          <option value="">ללא (לא מדריך/ה)</option>
          {SUBJECTS.map((s) => (
            <option key={s} value={s}>
              {SUBJECT_LABEL_HE[s]}
            </option>
          ))}
        </select>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isAdmin}
          onChange={(e) => setIsAdmin(e.target.checked)}
          disabled={isSelf}
        />
        מנהל/ת (גישה מלאה)
      </label>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
          disabled={isSelf}
        />
        פעיל/ה
      </label>

      {isSelf && (
        <p className="text-xs text-muted-foreground">
          לא ניתן להסיר את הרשאת המנהל שלך או להשבית את עצמך.
        </p>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      <Button type="submit" disabled={pending}>
        {pending ? 'שומר…' : mode === 'create' ? 'הוספה' : 'שמירה'}
      </Button>
    </form>
  )
}

// 10 characters, avoiding look-alikes (0/O, 1/l/I) so it's easy to read out.
function generatePassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bytes = new Uint32Array(10)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => chars[b % chars.length]).join('')
}