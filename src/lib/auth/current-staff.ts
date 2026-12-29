import { createClient } from '@/lib/supabase/server';
import { type Subject } from '../students/labels';

export type CurrentStaff = {
    id: string
    fullName: string
    isAdmin: boolean
    instructorSubject: Subject | null
    isActive: boolean
}

export async function getCurrentStaff(): Promise<CurrentStaff | null> {
    const supabase = await createClient()
    const {
        data: { user },
    } = await supabase.auth.getUser()
    if (!user) return null

    const { data } = await supabase
        .from('staff')
        .select('id, full_name, is_admin, instructor_subject, is_active')
        .eq('id', user.id)
        .maybeSingle()

    if (!data) return null
    return {
        id: data.id,
        fullName: data.full_name,
        isAdmin: data.is_admin,
        instructorSubject: data.instructor_subject as Subject | null,
        isActive: data.is_active,
    }
}