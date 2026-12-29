import { notFound } from 'next/navigation';
import Link from 'next/link';
import { getCamp } from '@/lib/camps/queries';
import { CAMP_TYPE_LABEL_HE, CLUSTER_LABEL_HE } from '@/lib/camps/labels';
import { SUBJECT_LABEL_HE } from '@/lib/students/labels';
import { getNoteSlotsForCamp } from '@/lib/notes/queries';
import { getCurrentStaff } from '@/lib/auth/current-staff';
import { CampNotesSection } from './notes-section';
import { listTasksForCamp } from '@/lib/tasks/queries';
import { todayInIsrael } from '@/lib/camps/queries';
import { buttonVariants } from '@/components/ui/button';
import { TaskList } from '@/app/tasks/task-list';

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

export default async function CampDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [camp, slots, staff, tasks] = await Promise.all([
    getCamp(id),
    getNoteSlotsForCamp(id),
    getCurrentStaff(),
    listTasksForCamp(id),
  ]);
  if (!camp) notFound();

  const fields: Array<[string, string]> = [
    ['סוג', CAMP_TYPE_LABEL_HE[camp.camp_type]],
    ['תאריכים', formatDateRange(camp.start_date, camp.end_date)],
    ['מיקום', camp.location ?? '—'],
  ];
  if (camp.subject) {
    fields.push(['מקצוע', SUBJECT_LABEL_HE[camp.subject]]);
  }
  if (camp.cluster) {
    fields.push(['אשכול', CLUSTER_LABEL_HE[camp.cluster]]);
  }
  fields.push(['קוד מחנה', camp.camp_code ?? '—']);
  fields.push(['מחזור', `${camp.cohort_year}–${camp.cohort_year + 1}`]);

  return (
    <div dir="rtl" className="container mx-auto max-w-3xl p-6">
      <div className="mb-4">
        <Link href="/camps" className="text-primary hover:underline">
          → חזרה לרשימת המחנות
        </Link>
      </div>

      <h1 className="mb-6 text-3xl font-bold tracking-tight">{camp.name}</h1>

      <div className="mb-8 grid grid-cols-1 gap-x-6 gap-y-4 rounded-xl border bg-card p-5 shadow-sm md:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <div className="text-xs text-muted-foreground">{label}</div>
            <div>{value}</div>
          </div>
        ))}
      </div>

      <div className="space-y-6">
        {staff && (
          <CampNotesSection
            campId={id}
            slots={slots}
            currentStaffId={staff.id}
            currentStaffIsAdmin={staff.isAdmin}
          />
        )}

        <section>
          <div className="mb-2 flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold">משימות</h2>
            <Link href={`/tasks/new?camp=${id}`} className={buttonVariants({ variant: 'outline', size: 'sm' })}>
              משימה חדשה למחנה
            </Link>
          </div>
          <TaskList tasks={tasks} today={todayInIsrael()} empty="אין משימות למחנה זה." showCamp={false} />
        </section>
      </div>
    </div>
  );
}