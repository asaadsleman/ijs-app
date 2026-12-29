import { createClient } from '@/lib/supabase/server';
import type { Subject, Gender } from './labels';

export type Student = {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  email: string | null;
  gender: Gender | null;
  birth_date: string | null;
  city: string | null;
  school: string | null;
  health_notes: string | null;
  other_programs: string | null;
  important_info: string | null;
  drive_photo_id: string | null;
  subject_a: Subject;
  subject_b: Subject;
  cohort_year: number;
  is_active: boolean;
};

export type StudentStatusFilter = 'active' | 'inactive' | 'all';

export async function listStudents(opts: {
  cohortYear: number;
  status: StudentStatusFilter;
}): Promise<Student[]> {
  const supabase = await createClient();
  let query = supabase
    .from('students')
    .select(
      'id, first_name, last_name, phone, email, gender, birth_date, city, school, health_notes, other_programs, important_info, drive_photo_id, subject_a, subject_b, cohort_year, is_active'
    )
    .is('deleted_at', null)
    .eq('cohort_year', opts.cohortYear)
    .order('last_name', { ascending: true })
    .order('first_name', { ascending: true });

  if (opts.status === 'active') query = query.eq('is_active', true);
  else if (opts.status === 'inactive') query = query.eq('is_active', false);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Student[];
}

export async function getStudent(id: string): Promise<Student | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('students')
    .select(
      'id, first_name, last_name, phone, email, gender, birth_date, city, school, health_notes, other_programs, important_info, drive_photo_id, subject_a, subject_b, cohort_year, is_active'
    )
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return (data as Student) ?? null;
}

export async function listCohortYears(): Promise<number[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('cohorts')
    .select('year')
    .order('year', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((c: { year: number }) => c.year);
}

export async function getCurrentCohortYear(): Promise<number | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('cohorts')
    .select('year')
    .eq('is_current', true)
    .maybeSingle();
  if (error) throw error;
  return (data as { year: number } | null)?.year ?? null;
}