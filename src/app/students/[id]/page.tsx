import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getStudent } from '@/lib/students/queries';
import { SUBJECT_LABEL_HE, GENDER_LABEL_HE } from '@/lib/students/labels';
import { StudentNotesHistory } from './notes-history';
import { StudentStatusToggle } from './student-status-toggle';
import { getCurrentStaff } from '@/lib/auth/current-staff';
import { getStudentHomework } from '@/lib/homework/queries';
import { todayInIsrael } from '@/lib/camps/queries';
import { StudentHomeworkHistory } from './homework-history';
import { SubjectChange } from './subject-change';
import { HeartPulse } from 'lucide-react';
import { SubjectBadge } from '@/components/subject-badge';

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('he-IL', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [student, me, homework] = await Promise.all([
    getStudent(id),
    getCurrentStaff(),
    getStudentHomework(id),
  ]);
  if (!student) notFound();

  const fields: Array<[string, string]> = [
    ['שם פרטי', student.first_name],
    ['שם משפחה', student.last_name],
    ['מגדר', student.gender ? GENDER_LABEL_HE[student.gender] : '—'],
    ['תאריך לידה', formatDate(student.birth_date)],
    ['טלפון', student.phone ?? '—'],
    ['מייל', student.email ?? '—'],
    ['יישוב', student.city ?? '—'],
    ['בית ספר', student.school ?? '—'],
    ['מקצוע A', SUBJECT_LABEL_HE[student.subject_a] ?? student.subject_a],
    ['מקצוע B', SUBJECT_LABEL_HE[student.subject_b] ?? student.subject_b],
    ['מחזור', `${student.cohort_year}–${student.cohort_year + 1}`],
    ['סטטוס', student.is_active ? 'פעיל' : 'לא פעיל'],
  ];

  return (
    <div dir="rtl" className="container mx-auto max-w-3xl p-6">
      <div className="mb-4 flex items-center justify-between gap-4">
        <Link href="/students" className="text-primary hover:underline">
          → חזרה לרשימה
        </Link>
        {me?.isAdmin && (
          <StudentStatusToggle studentId={student.id} isActive={student.is_active} />
        )}
      </div>

      <div className="mb-6 flex gap-6">
        <div
          className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-3xl font-bold text-primary"
          aria-hidden
        >
          {student.first_name.charAt(0)}
          {student.last_name.charAt(0)}
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">
            {student.first_name} {student.last_name}
          </h1>
          <div className="mt-1 text-muted-foreground">
            <span className="flex gap-1.5">
              <SubjectBadge subject={student.subject_a} />
              <SubjectBadge subject={student.subject_b} />
            </span>
          </div>
          {me?.isAdmin && (
            <div className="mt-2">
              <SubjectChange
                studentId={student.id}
                subjectA={student.subject_a}
                subjectB={student.subject_b}
              />
            </div>
          )}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border bg-card p-5 shadow-sm md:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <div className="text-xs text-muted-foreground">{label}</div>
            <div>{value}</div>
          </div>
        ))}
      </div>

      {(student.health_notes ||
        student.other_programs ||
        student.important_info) && (
        <div className="mb-8 space-y-4">
          {student.health_notes && (
            <section className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
              <h2 className="mb-1 flex items-center gap-2 font-semibold">
                <HeartPulse className="size-4" aria-hidden />
                הערה למצב בריאותי
              </h2>
              <p className="whitespace-pre-wrap">{student.health_notes}</p>
            </section>
          )}
          {student.other_programs && (
            <section className="rounded-xl border bg-card p-4 shadow-sm">
              <h2 className="mb-1 font-semibold">תכניות נוספות</h2>
              <p className="whitespace-pre-wrap">{student.other_programs}</p>
            </section>
          )}
          {student.important_info && (
            <section className="rounded-xl border bg-card p-4 shadow-sm">
              <h2 className="mb-1 font-semibold">הערות כלליות</h2>
              <p className="whitespace-pre-wrap">{student.important_info}</p>
            </section>
          )}
        </div>
      )}
      <StudentNotesHistory studentId={id} />
      <div className="mt-8">
        <StudentHomeworkHistory rows={homework} today={todayInIsrael()} />
      </div>
    </div>
  );
}