import Link from 'next/link';
import {
  listCamps,
  type Camp,
  type CampsFilter,
} from '@/lib/camps/queries';
import { CAMP_TYPE_LABEL_HE, CLUSTER_LABEL_HE } from '@/lib/camps/labels';
import type { Subject } from '@/lib/students/labels';
import { todayInIsrael } from '@/lib/camps/queries';
import { countdownLabel } from '@/lib/camps/countdown';
import { daysBetween } from '@/lib/dashboard/queries';
import { MapPin, Tent } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { SubjectBadge } from '@/components/subject-badge';
import {
  listCohortYears,
  getCurrentCohortYear,
} from '@/lib/students/queries';
import { CampsFilters } from './camp-filters';

function formatDateRange(startISO: string, endISO: string): string {
  const s = new Date(startISO);
  const e = new Date(endISO);
  const fmt = new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  if (startISO === endISO) return fmt.format(s);
  return `${fmt.format(s)} – ${fmt.format(e)}`;
}

const SUBJECT_EDGE: Record<Subject, string> = {
  chemistry: 'border-s-emerald-500',
  math: 'border-s-sky-500',
  physics: 'border-s-amber-500',
  cs: 'border-s-violet-500',
};

// Split camps take their subject's colour, study days their cluster's.
function edgeColor(c: Camp): string {
  if (c.camp_type === 'closing') return 'border-s-primary';
  if (c.camp_type === 'split' && c.subject) return SUBJECT_EDGE[c.subject];
  if (c.camp_type === 'study_day') {
    return c.cluster === 'b' ? 'border-s-rose-400' : 'border-s-teal-500';
  }
  return 'border-s-slate-300';
}

function monthKey(iso: string): string {
  // iso is YYYY-MM-DD; parsing gives UTC midnight, and Israel is UTC+2/+3,
  // so the calendar month is preserved.
  const d = new Date(iso);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function monthLabel(iso: string): string {
  return new Intl.DateTimeFormat('he-IL', {
    timeZone: 'Asia/Jerusalem',
    month: 'long',
    year: 'numeric',
  }).format(new Date(iso));
}

function groupByMonth(
  camps: Camp[],
): Array<{ key: string; label: string; camps: Camp[] }> {
  const groups = new Map<string, { label: string; camps: Camp[] }>();
  for (const c of camps) {
    const key = monthKey(c.start_date);
    if (!groups.has(key)) {
      groups.set(key, { label: monthLabel(c.start_date), camps: [] });
    }
    groups.get(key)!.camps.push(c);
  }
  return [...groups.entries()].map(([key, v]) => ({ key, ...v }));
}

export default async function CampsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; filter?: string }>;
}) {
  const params = await searchParams;

  const cohorts = await listCohortYears();
  const current = await getCurrentCohortYear();

  const requested = params.cohort ? parseInt(params.cohort, 10) : NaN;
  const cohortYear =
    Number.isFinite(requested) && cohorts.includes(requested)
      ? requested
      : current;

  const filter: CampsFilter =
    params.filter === 'past' || params.filter === 'all'
      ? params.filter
      : 'upcoming';

  if (cohortYear == null) {
    return (
      <div dir="rtl" className="container mx-auto p-6">
        <h1 className="text-3xl font-bold tracking-tight mb-4">מחנות</h1>
        <p className="text-muted-foreground">אין מחזור פעיל במערכת.</p>
      </div>
    );
  }

  const camps = await listCamps({ cohortYear, filter });
  const groups = groupByMonth(camps);
  const today = todayInIsrael();
  const showCountdown = (c: Camp) =>
    c.end_date >= today && daysBetween(today, c.start_date) <= 30;

  return (
    <div dir="rtl" className="container mx-auto p-6">
      <h1 className="text-3xl font-bold tracking-tight mb-6">מחנות</h1>

      <CampsFilters
        cohorts={cohorts}
        currentCohort={cohortYear}
        currentFilter={filter}
      />

      <div className="mt-4 text-sm text-muted-foreground">{camps.length} מחנות</div>

      <div className="mt-6 space-y-8">
        {groups.map((g) => (
          <section key={g.key}>
            <h2 className="mb-3 border-b pb-1 text-lg font-semibold">
              {g.label}
            </h2>
            <ul className="space-y-2">
              {g.camps.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/camps/${c.id}`}
                    className={`block rounded-xl border border-s-4 bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md ${edgeColor(c)}`}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-base font-semibold">
                        {c.name}
                        {showCountdown(c) && (
                          <Badge>{countdownLabel(today, c.start_date, c.end_date)}</Badge>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {formatDateRange(c.start_date, c.end_date)}
                      </div>
                    </div>
                    <div className="mt-1 text-sm text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span>
                          {CAMP_TYPE_LABEL_HE[c.camp_type]}
                          {c.cluster && ` · קלאסטר ${CLUSTER_LABEL_HE[c.cluster]}`}
                        </span>
                        {c.subject && <SubjectBadge subject={c.subject} />}
                        {c.location && (
                          <span className="flex items-center gap-1">
                            <MapPin className="size-3.5" aria-hidden />
                            {c.location}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {camps.length === 0 && (
          <EmptyState icon={Tent} text="אין מחנות להצגה" />
        )}
      </div>
    </div>
  );
}