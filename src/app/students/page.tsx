import {
  listStudents,
  listCohortYears,
  getCurrentCohortYear,
  type StudentStatusFilter,
} from '@/lib/students/queries';
import { StudentsTable } from './students-table';

export default async function StudentsPage({
  searchParams,
}: {
  searchParams: Promise<{ cohort?: string; status?: string }>;
}) {
  const params = await searchParams;

  const cohorts = await listCohortYears();
  const current = await getCurrentCohortYear();

  const requestedCohort = params.cohort ? parseInt(params.cohort, 10) : NaN;
  const cohortYear =
    Number.isFinite(requestedCohort) && cohorts.includes(requestedCohort)
      ? requestedCohort
      : current;

  const status: StudentStatusFilter =
    params.status === 'inactive' || params.status === 'all'
      ? params.status
      : 'active';

  if (cohortYear == null) {
    return (
      <div dir="rtl" className="container mx-auto p-6">
        <h1 className="text-3xl font-bold tracking-tight mb-4">רשימת תלמידים</h1>
        <p className="text-muted-foreground">אין מחזור פעיל במערכת.</p>
      </div>
    );
  }

  const students = await listStudents({ cohortYear, status });

  return (
    <div dir="rtl" className="container mx-auto p-6">
      <h1 className="text-3xl font-bold tracking-tight mb-6">רשימת תלמידים</h1>
      <StudentsTable
        students={students}
        cohorts={cohorts}
        currentCohort={cohortYear}
        currentStatus={status}
      />
    </div>
  );
}