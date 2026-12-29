'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Search, UserSearch } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/empty-state';
import { SubjectBadge } from '@/components/subject-badge';
import type { Student, StudentStatusFilter } from '@/lib/students/queries';

const HEADERS = ['שם משפחה', 'שם פרטי', 'מקצוע A', 'מקצוע B', 'יישוב', 'בית ספר', 'סטטוס'];

const fieldClass =
  'h-10 rounded-lg border border-input bg-card px-3 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function StudentsTable({
  students,
  cohorts,
  currentCohort,
  currentStatus,
}: {
  students: Student[];
  cohorts: number[];
  currentCohort: number;
  currentStatus: StudentStatusFilter;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim();
    if (!q) return students;
    return students.filter(
      (s) => s.first_name.includes(q) || s.last_name.includes(q),
    );
  }, [students, search]);

  function updateParam(key: string, value: string) {
    const params = new URLSearchParams(searchParams.toString());
    params.set(key, value);
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-50 flex-1">
          <Search
            className="pointer-events-none absolute start-3 top-3 size-4 text-muted-foreground"
            aria-hidden
          />
          <input
            type="search"
            placeholder="חיפוש לפי שם..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className={`${fieldClass} w-full ps-9`}
            dir="rtl"
          />
        </div>
        <select
          value={currentCohort}
          onChange={(e) => updateParam('cohort', e.target.value)}
          className={fieldClass}
          aria-label="מחזור"
        >
          {cohorts.map((y) => (
            <option key={y} value={y}>{`${y}–${y + 1}`}</option>
          ))}
        </select>
        <select
          value={currentStatus}
          onChange={(e) => updateParam('status', e.target.value)}
          className={fieldClass}
          aria-label="סטטוס"
        >
          <option value="active">פעילים</option>
          <option value="inactive">לא פעילים</option>
          <option value="all">הכל</option>
        </select>
      </div>

      <div className="text-sm text-muted-foreground">{filtered.length} תלמידים</div>

      <div className="overflow-x-auto rounded-xl border bg-card shadow-sm">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b bg-muted/60 text-sm text-muted-foreground">
              {HEADERS.map((h) => (
                <th key={h} className="px-4 py-3 text-right font-medium whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => (
              <StudentRow key={s.id} student={s} />
            ))}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={HEADERS.length}>
                  <EmptyState icon={UserSearch} text="לא נמצאו תלמידים" />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function StudentRow({ student: s }: { student: Student }) {
  const href = `/students/${s.id}`;
  const cells = [
    <span key="last" className="flex items-center gap-3 font-semibold group-hover:text-primary">
      <span
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary"
        aria-hidden
      >
        {s.first_name.charAt(0)}
        {s.last_name.charAt(0)}
      </span>
      {s.last_name}
    </span>,
    <span key="first" className="font-semibold group-hover:text-primary">{s.first_name}</span>,
    <SubjectBadge key="a" subject={s.subject_a} />,
    <SubjectBadge key="b" subject={s.subject_b} />,
    s.city ?? '—',
    s.school ?? '—',
    s.is_active ? (
      <Badge key="status" variant="secondary" className="bg-green-100 text-green-800">
        פעיל
      </Badge>
    ) : (
      <Badge key="status" variant="secondary">לא פעיל</Badge>
    ),
  ];

  return (
    <tr className="group border-b transition-colors last:border-0 focus-within:bg-primary/5 hover:bg-primary/5">
      {/* Every cell links to the student, so the whole row is clickable.
          Only the first is a tab stop, to keep keyboard navigation short. */}
      {cells.map((cell, i) => (
        <td key={HEADERS[i]} className="p-0">
          <Link
            href={href}
            tabIndex={i === 0 ? undefined : -1}
            className="flex h-13 items-center px-4 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          >
            {cell}
          </Link>
        </td>
      ))}
    </tr>
  );
}