import { createClient } from '@/lib/supabase/server';
import type { CampType, Cluster } from './labels';
import type { Subject } from '@/lib/students/labels';

export type Camp = {
  id: string;
  camp_code: string | null;
  name: string;
  camp_type: CampType;
  subject: Subject | null;
  cluster: Cluster | null;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  location: string | null;
  cohort_year: number;
  drive_folder_id: string | null;
};

export type CampsFilter = 'upcoming' | 'past' | 'all';

const CAMP_COLUMNS =
  'id, camp_code, name, camp_type, subject, cluster, start_date, end_date, location, cohort_year, drive_folder_id';

// Today's date in Asia/Jerusalem, as YYYY-MM-DD, for date-only comparisons.
export function todayInIsrael(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export async function listCamps(opts: {
  cohortYear: number;
  filter: CampsFilter;
}): Promise<Camp[]> {
  const supabase = await createClient();
  let query = supabase
    .from('camps')
    .select(CAMP_COLUMNS)
    .is('deleted_at', null)
    .eq('cohort_year', opts.cohortYear)
    .order('start_date', { ascending: true });

  const today = todayInIsrael();
  if (opts.filter === 'upcoming') query = query.gte('end_date', today);
  else if (opts.filter === 'past') query = query.lt('end_date', today);

  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []) as Camp[];
}

export async function getCamp(id: string): Promise<Camp | null> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('camps')
    .select(CAMP_COLUMNS)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return (data as Camp) ?? null;
}