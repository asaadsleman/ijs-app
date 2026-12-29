'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { CampsFilter } from '@/lib/camps/queries';

export function CampsFilters({
  cohorts,
  currentCohort,
  currentFilter,
}: {
  cohorts: number[];
  currentCohort: number;
  currentFilter: CampsFilter;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <select
        value={currentCohort}
        onChange={(e) => updateParam('cohort', e.target.value)}
        className="h-10 rounded-lg border border-input bg-card px-3 shadow-xs"
        aria-label="מחזור"
      >
        {cohorts.map((y) => (
          <option key={y} value={y}>{`${y}–${y + 1}`}</option>
        ))}
      </select>
      <select
        value={currentFilter}
        onChange={(e) => updateParam('filter', e.target.value)}
        className="h-10 rounded-lg border border-input bg-card px-3 shadow-xs"
        aria-label="סינון"
      >
        <option value="upcoming">קרובים</option>
        <option value="past">היו</option>
        <option value="all">הכל</option>
      </select>
    </div>
  );
}