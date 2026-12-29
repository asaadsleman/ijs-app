import { createClient } from '@/lib/supabase/server'
import type { Subject } from '@/lib/students/labels'

export type StaffMember = {
  id: string
  login_email: string
  google_email: string | null
  full_name: string
  is_admin: boolean
  instructor_subject: Subject | null
  is_active: boolean
}

const COLUMNS =
  'id, login_email, google_email, full_name, is_admin, instructor_subject, is_active'

export async function listStaff(): Promise<StaffMember[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('staff')
    .select(COLUMNS)
    .order('is_active', { ascending: false })
    .order('full_name', { ascending: true })
  if (error) throw error
  return (data ?? []) as StaffMember[]
}

export async function getStaffMember(id: string): Promise<StaffMember | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('staff')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return (data as StaffMember | null) ?? null
}