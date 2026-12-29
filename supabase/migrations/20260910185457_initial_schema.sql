-- ============================================================================
-- Israeli Junior Science PWA — Initial Schema (Phase 1)
-- ============================================================================
-- Locked decisions covered by this migration (see DECISIONS.md):
--   §7  Foundational principles (soft-delete, cohort model, audit fields)
--   §8  All data-model sections EXCEPT §8.10 attendance (deferred)
--   §9  RLS strategy (is_admin / instructor_subject helpers)
--
-- Deferred to later migrations:
--   - camp_sessions + attendance (§8.10)
--   - Any admin UI-only tables that emerge later
--
-- Conventions:
--   - snake_case enum values
--   - Soft-delete via deleted_at on content tables
--   - is_active on staff (never deleted)
--   - Partial unique indexes for soft-deletable rows: WHERE deleted_at IS NULL
--   - Pre-creation / backfill logic lives in server actions, NOT triggers
--   - camp_attendance_days date-range validation is app-layer (Zod), NOT trigger
--   - "Active staff must have a role" is app-layer (Zod), NOT a CHECK constraint
-- ============================================================================


-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
-- pgcrypto ships with Supabase; gen_random_uuid() is native to Postgres 13+.
-- No extensions needed.


-- ============================================================================
-- 2. ENUMS  (snake_case values; adding values later = safe, removing = painful)
-- ============================================================================

CREATE TYPE subject AS ENUM ('chemistry', 'math', 'physics', 'cs');

CREATE TYPE camp_type AS ENUM ('study_day', 'regular', 'split', 'closing');

CREATE TYPE cluster AS ENUM ('a', 'b');

CREATE TYPE gender AS ENUM ('male', 'female', 'other', 'prefer_not_to_say');

CREATE TYPE task_status AS ENUM ('open', 'done', 'cancelled');


-- ============================================================================
-- 3. HELPER FUNCTIONS  (generic; RLS helpers defined later, after staff exists)
-- ============================================================================

-- Generic updated_at trigger function. Attached to every table below.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;


-- ============================================================================
-- 4. TABLES  (in dependency order)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 4.1  cohorts
-- ---------------------------------------------------------------------------
CREATE TABLE public.cohorts (
  year                        int PRIMARY KEY,
  is_current                  boolean NOT NULL DEFAULT false,
  drive_folder_id             text,
  photos_folder_id            text,
  student_photos_folder_id    text,
  staff_photos_folder_id      text,
  camps_folder_id             text,
  general_folder_id           text,
  created_at                  timestamptz NOT NULL DEFAULT now(),
  updated_at                  timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.cohorts.year IS
  'Starting calendar year of the cohort. 2026 = Sept 2026 – Jun 2027 school year.';

-- At most one current cohort at a time.
CREATE UNIQUE INDEX cohorts_only_one_current
  ON public.cohorts (is_current)
  WHERE is_current = true;

CREATE TRIGGER cohorts_set_updated_at
  BEFORE UPDATE ON public.cohorts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.2  staff
-- ---------------------------------------------------------------------------
-- Note: no CHECK constraint enforcing "admin OR instructor_subject". App layer
-- (Zod on the admin staff form) enforces "active staff must have a role".
-- This lets the auth trigger create a fresh row with no role assigned yet.
CREATE TABLE public.staff (
  id                  uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  login_email         text NOT NULL,
  google_email        text,
  full_name           text NOT NULL,
  is_admin            boolean NOT NULL DEFAULT false,
  instructor_subject  subject,
  is_active           boolean NOT NULL DEFAULT true,
  drive_photo_id      text,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now()
);

COMMENT ON COLUMN public.staff.google_email IS
  'Gmail to share Drive folders with. Falls back to login_email if null.';

CREATE INDEX staff_is_active_idx        ON public.staff (is_active);
CREATE INDEX staff_instructor_subject_idx ON public.staff (instructor_subject)
  WHERE instructor_subject IS NOT NULL;

CREATE TRIGGER staff_set_updated_at
  BEFORE UPDATE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.3  RLS helper functions  (now that staff exists)
-- ---------------------------------------------------------------------------
-- SECURITY DEFINER + fixed search_path is the standard Supabase pattern:
-- lets policies call these without triggering their own RLS.

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT is_admin FROM public.staff
      WHERE id = auth.uid() AND is_active = true),
    false
  );
$$;

CREATE OR REPLACE FUNCTION public.instructor_subject()
RETURNS subject
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT instructor_subject FROM public.staff
    WHERE id = auth.uid() AND is_active = true;
$$;


-- ---------------------------------------------------------------------------
-- 4.4  Auth trigger — provision staff row on new auth.users insert
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.staff (id, login_email, full_name, is_admin, instructor_subject, is_active)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    false,   -- admin assigns role via /admin/staff
    NULL,
    true     -- assumption: manual invite-only signup, so activate immediately.
             -- If we later open self-signup, flip this to false and gate the app
             -- behind an "awaiting approval" state.
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();


-- ---------------------------------------------------------------------------
-- 4.5  students
-- ---------------------------------------------------------------------------
CREATE TABLE public.students (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name      text NOT NULL,
  last_name       text NOT NULL,
  phone           text,
  email           text,
  gender          gender,
  birth_date      date,
  city            text,
  school          text,
  health_notes    text,
  other_programs  text,
  important_info  text,
  drive_photo_id  text,
  subject_a       subject NOT NULL,
  subject_b       subject NOT NULL,
  cohort_year     int NOT NULL,
  is_active       boolean NOT NULL DEFAULT true,
  deleted_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES public.staff(id),
  updated_by      uuid REFERENCES public.staff(id),
  CONSTRAINT students_subjects_distinct CHECK (subject_a <> subject_b)
);

CREATE INDEX students_cohort_year_idx      ON public.students (cohort_year);
CREATE INDEX students_subject_a_idx        ON public.students (subject_a);
CREATE INDEX students_subject_b_idx        ON public.students (subject_b);
CREATE INDEX students_is_active_idx        ON public.students (is_active) WHERE deleted_at IS NULL;
CREATE INDEX students_last_first_name_idx  ON public.students (last_name, first_name) WHERE deleted_at IS NULL;

CREATE TRIGGER students_set_updated_at
  BEFORE UPDATE ON public.students
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.6  camps
-- ---------------------------------------------------------------------------
CREATE TABLE public.camps (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name             text NOT NULL,
  camp_type        camp_type NOT NULL,
  subject          subject,
  cluster          cluster,
  start_date       date NOT NULL,
  end_date         date NOT NULL,
  location         text,
  cohort_year      int NOT NULL,
  drive_folder_id  text,
  deleted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT camps_date_range         CHECK (end_date >= start_date),
  CONSTRAINT camps_type_fields_valid  CHECK (
       (camp_type = 'split'      AND subject IS NOT NULL AND cluster IS NULL)
    OR (camp_type = 'study_day'  AND cluster IS NOT NULL AND subject IS NULL)
    OR (camp_type IN ('regular','closing') AND subject IS NULL AND cluster IS NULL)
  )
);

CREATE INDEX camps_cohort_year_idx ON public.camps (cohort_year) WHERE deleted_at IS NULL;
CREATE INDEX camps_start_date_idx  ON public.camps (start_date)  WHERE deleted_at IS NULL;

CREATE TRIGGER camps_set_updated_at
  BEFORE UPDATE ON public.camps
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.7  camp_subject_folders  (lazy-created per-subject Drive subfolders)
-- ---------------------------------------------------------------------------
CREATE TABLE public.camp_subject_folders (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  camp_id          uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
  subject          subject NOT NULL,
  drive_folder_id  text NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT camp_subject_folders_unique UNIQUE (camp_id, subject)
);

CREATE TRIGGER camp_subject_folders_set_updated_at
  BEFORE UPDATE ON public.camp_subject_folders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.8  student_notes
-- ---------------------------------------------------------------------------
CREATE TABLE public.student_notes (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id  uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  camp_id     uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
  subject     subject NOT NULL,
  author_id   uuid NOT NULL REFERENCES public.staff(id),
  body        text NOT NULL,
  deleted_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  created_by  uuid REFERENCES public.staff(id),
  updated_by  uuid REFERENCES public.staff(id)
);

-- One live note per student per camp per subject. Doubles as the ON CONFLICT
-- target for the create-or-edit UPSERT (§8.4).
CREATE UNIQUE INDEX student_notes_unique_active
  ON public.student_notes (student_id, camp_id, subject)
  WHERE deleted_at IS NULL;

CREATE INDEX student_notes_camp_idx    ON public.student_notes (camp_id)    WHERE deleted_at IS NULL;
CREATE INDEX student_notes_student_idx ON public.student_notes (student_id) WHERE deleted_at IS NULL;

CREATE TRIGGER student_notes_set_updated_at
  BEFORE UPDATE ON public.student_notes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.9  tasks + task_assignees + task_attachments
-- ---------------------------------------------------------------------------
CREATE TABLE public.tasks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title            text NOT NULL,
  description      text NOT NULL DEFAULT '',
  camp_id          uuid REFERENCES public.camps(id) ON DELETE SET NULL,
  subject          subject,
  start_date       date NOT NULL DEFAULT (now() AT TIME ZONE 'Asia/Jerusalem')::date,
  notify_at        timestamptz,
  due_at           date NOT NULL,
  status           task_status NOT NULL DEFAULT 'open',
  completed_at     timestamptz,
  completed_by     uuid REFERENCES public.staff(id),
  drive_folder_id  text,
  created_by       uuid NOT NULL REFERENCES public.staff(id),
  deleted_at       timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid REFERENCES public.staff(id),
  CONSTRAINT tasks_completed_fields_consistent CHECK (
    (status = 'done' AND completed_at IS NOT NULL AND completed_by IS NOT NULL)
    OR (status <> 'done' AND completed_at IS NULL AND completed_by IS NULL)
  )
);

CREATE INDEX tasks_status_idx      ON public.tasks (status)  WHERE deleted_at IS NULL;
CREATE INDEX tasks_due_at_idx      ON public.tasks (due_at)  WHERE deleted_at IS NULL AND status = 'open';
CREATE INDEX tasks_camp_idx        ON public.tasks (camp_id) WHERE deleted_at IS NULL;
CREATE INDEX tasks_subject_idx     ON public.tasks (subject) WHERE deleted_at IS NULL;
CREATE INDEX tasks_created_by_idx  ON public.tasks (created_by);

CREATE TRIGGER tasks_set_updated_at
  BEFORE UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


CREATE TABLE public.task_assignees (
  task_id   uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  staff_id  uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, staff_id)
);

CREATE INDEX task_assignees_staff_idx ON public.task_assignees (staff_id);


CREATE TABLE public.task_attachments (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id        uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  drive_file_id  text NOT NULL,
  drive_url      text NOT NULL,
  filename       text NOT NULL,
  mime_type      text NOT NULL,
  size_bytes     bigint NOT NULL,
  uploaded_by    uuid NOT NULL REFERENCES public.staff(id),
  uploaded_at    timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX task_attachments_task_idx ON public.task_attachments (task_id);


-- ---------------------------------------------------------------------------
-- 4.10  homeworks + homework_submissions
-- ---------------------------------------------------------------------------
CREATE TABLE public.homeworks (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  subject         subject NOT NULL,
  camp_id         uuid REFERENCES public.camps(id) ON DELETE SET NULL,
  assigned_at     date NOT NULL,
  due_at          date NOT NULL,
  grading_scheme  text,
  deleted_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES public.staff(id),
  updated_by      uuid REFERENCES public.staff(id),
  CONSTRAINT homeworks_date_range CHECK (due_at >= assigned_at)
);

CREATE INDEX homeworks_subject_idx     ON public.homeworks (subject)  WHERE deleted_at IS NULL;
CREATE INDEX homeworks_assigned_at_idx ON public.homeworks (assigned_at) WHERE deleted_at IS NULL;

CREATE TRIGGER homeworks_set_updated_at
  BEFORE UPDATE ON public.homeworks
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- Pre-created by server action on homeworks insert (one row per eligible student).
-- Also backfilled by server action on student subject change (open homeworks only).
CREATE TABLE public.homework_submissions (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  homework_id    uuid NOT NULL REFERENCES public.homeworks(id) ON DELETE CASCADE,
  student_id     uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  submitted_at   timestamptz,          -- NULL = not submitted
  grade_display  text,                 -- freeform: "87", "A-", "8/10 great work"
  grading_notes  text,
  graded_by      uuid REFERENCES public.staff(id),
  deleted_at     timestamptz,
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  created_by     uuid REFERENCES public.staff(id),
  updated_by     uuid REFERENCES public.staff(id)
);

CREATE UNIQUE INDEX homework_submissions_unique_active
  ON public.homework_submissions (homework_id, student_id)
  WHERE deleted_at IS NULL;

CREATE INDEX homework_submissions_homework_idx ON public.homework_submissions (homework_id) WHERE deleted_at IS NULL;
CREATE INDEX homework_submissions_student_idx  ON public.homework_submissions (student_id)  WHERE deleted_at IS NULL;

CREATE TRIGGER homework_submissions_set_updated_at
  BEFORE UPDATE ON public.homework_submissions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.11  camp_attendance_days
-- ---------------------------------------------------------------------------
-- attendance_date must fall within the camp's date range — enforced at the
-- app layer (Zod on the server action), not with a trigger.
CREATE TABLE public.camp_attendance_days (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id          uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  camp_id           uuid NOT NULL REFERENCES public.camps(id) ON DELETE CASCADE,
  attendance_date   date NOT NULL,
  notes             text,
  deleted_at        timestamptz,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  created_by        uuid REFERENCES public.staff(id),
  updated_by        uuid REFERENCES public.staff(id)
);

CREATE UNIQUE INDEX camp_attendance_days_unique_active
  ON public.camp_attendance_days (staff_id, camp_id, attendance_date)
  WHERE deleted_at IS NULL;

CREATE INDEX camp_attendance_days_staff_idx ON public.camp_attendance_days (staff_id) WHERE deleted_at IS NULL;
CREATE INDEX camp_attendance_days_camp_idx  ON public.camp_attendance_days (camp_id)  WHERE deleted_at IS NULL;
CREATE INDEX camp_attendance_days_date_idx  ON public.camp_attendance_days (attendance_date) WHERE deleted_at IS NULL;

CREATE TRIGGER camp_attendance_days_set_updated_at
  BEFORE UPDATE ON public.camp_attendance_days
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


-- ---------------------------------------------------------------------------
-- 4.12  hours_entries + hours_exports
-- ---------------------------------------------------------------------------
CREATE TABLE public.hours_entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id        uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  entry_date      date NOT NULL,
  duration_hours  numeric(5,2) NOT NULL,
  description     text NOT NULL,
  camp_id         uuid REFERENCES public.camps(id) ON DELETE SET NULL,
  task_id         uuid REFERENCES public.tasks(id) ON DELETE SET NULL,
  homework_id     uuid REFERENCES public.homeworks(id) ON DELETE SET NULL,
  deleted_at      timestamptz,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_by      uuid REFERENCES public.staff(id),
  updated_by      uuid REFERENCES public.staff(id),
  CONSTRAINT hours_entries_duration_positive CHECK (duration_hours > 0),
  CONSTRAINT hours_entries_at_most_one_link  CHECK (
    (CASE WHEN camp_id     IS NOT NULL THEN 1 ELSE 0 END
   + CASE WHEN task_id     IS NOT NULL THEN 1 ELSE 0 END
   + CASE WHEN homework_id IS NOT NULL THEN 1 ELSE 0 END) <= 1
  )
);

CREATE INDEX hours_entries_staff_idx       ON public.hours_entries (staff_id)   WHERE deleted_at IS NULL;
CREATE INDEX hours_entries_entry_date_idx  ON public.hours_entries (entry_date) WHERE deleted_at IS NULL;
CREATE INDEX hours_entries_camp_idx        ON public.hours_entries (camp_id)    WHERE deleted_at IS NULL AND camp_id IS NOT NULL;
CREATE INDEX hours_entries_task_idx        ON public.hours_entries (task_id)    WHERE deleted_at IS NULL AND task_id IS NOT NULL;
CREATE INDEX hours_entries_homework_idx    ON public.hours_entries (homework_id) WHERE deleted_at IS NULL AND homework_id IS NOT NULL;

CREATE TRIGGER hours_entries_set_updated_at
  BEFORE UPDATE ON public.hours_entries
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();


CREATE TABLE public.hours_exports (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id          uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  exported_by       uuid NOT NULL REFERENCES public.staff(id),
  title             text NOT NULL,
  date_range_start  date NOT NULL,
  date_range_end    date NOT NULL,
  total_hours       numeric(7,2) NOT NULL,
  total_camp_days   int NOT NULL,
  exported_at       timestamptz NOT NULL DEFAULT now(),
  file_name         text NOT NULL,
  notes             text,
  CONSTRAINT hours_exports_date_range CHECK (date_range_end >= date_range_start)
);

CREATE INDEX hours_exports_staff_idx       ON public.hours_exports (staff_id);
CREATE INDEX hours_exports_exported_at_idx ON public.hours_exports (exported_at);


-- ---------------------------------------------------------------------------
-- 4.13  drive_sync_log + drive_permission_state
-- ---------------------------------------------------------------------------
CREATE TABLE public.drive_sync_log (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  operation       text NOT NULL,
  entity_type     text NOT NULL,
  entity_id       uuid,
  drive_file_id   text,
  status          text NOT NULL,
  error_message   text,
  created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX drive_sync_log_created_at_idx ON public.drive_sync_log (created_at DESC);
CREATE INDEX drive_sync_log_status_idx     ON public.drive_sync_log (status);


CREATE TABLE public.drive_permission_state (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  folder_id      text NOT NULL,
  google_email   text NOT NULL,
  permission_id  text NOT NULL,
  role           text NOT NULL,
  synced_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT drive_permission_state_unique UNIQUE (folder_id, google_email)
);

CREATE INDEX drive_permission_state_folder_idx ON public.drive_permission_state (folder_id);


-- ============================================================================
-- 5. ROW LEVEL SECURITY
-- ============================================================================
-- Enable RLS on every table. Policies below.

ALTER TABLE public.cohorts                 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students                ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camps                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camp_subject_folders    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_notes           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks                   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_assignees          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.task_attachments        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homeworks               ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.homework_submissions    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.camp_attendance_days    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hours_entries           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hours_exports           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_sync_log          ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drive_permission_state  ENABLE ROW LEVEL SECURITY;


-- ---------------------------------------------------------------------------
-- 5.1  cohorts — SELECT: any authenticated staff. Writes: admin.
-- ---------------------------------------------------------------------------
CREATE POLICY cohorts_select_authenticated ON public.cohorts
  FOR SELECT TO authenticated USING (true);

CREATE POLICY cohorts_admin_all ON public.cohorts
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ---------------------------------------------------------------------------
-- 5.2  staff — SELECT: any authenticated (everyone sees the roster). Writes: admin.
-- ---------------------------------------------------------------------------
CREATE POLICY staff_select_authenticated ON public.staff
  FOR SELECT TO authenticated USING (true);

CREATE POLICY staff_admin_all ON public.staff
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ---------------------------------------------------------------------------
-- 5.3  students — admins see all; instructors see only students in their subject.
--                 Writes: admin only.
-- ---------------------------------------------------------------------------
CREATE POLICY students_select_admin ON public.students
  FOR SELECT TO authenticated
  USING (public.is_admin());

CREATE POLICY students_select_instructor ON public.students
  FOR SELECT TO authenticated
  USING (
    public.instructor_subject() IS NOT NULL
    AND (subject_a = public.instructor_subject() OR subject_b = public.instructor_subject())
    AND deleted_at IS NULL
  );

CREATE POLICY students_admin_write ON public.students
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ---------------------------------------------------------------------------
-- 5.4  camps + camp_subject_folders — read: everyone. Writes: admin.
-- ---------------------------------------------------------------------------
CREATE POLICY camps_select_authenticated ON public.camps
  FOR SELECT TO authenticated USING (true);

CREATE POLICY camps_admin_write ON public.camps
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


CREATE POLICY camp_subject_folders_select_authenticated ON public.camp_subject_folders
  FOR SELECT TO authenticated USING (true);

CREATE POLICY camp_subject_folders_admin_write ON public.camp_subject_folders
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ---------------------------------------------------------------------------
-- 5.5  student_notes — admin: all. Instructor: subject-scoped read/write.
-- ---------------------------------------------------------------------------
CREATE POLICY student_notes_admin_all ON public.student_notes
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY student_notes_instructor_select ON public.student_notes
  FOR SELECT TO authenticated
  USING (subject = public.instructor_subject() AND deleted_at IS NULL);

CREATE POLICY student_notes_instructor_insert ON public.student_notes
  FOR INSERT TO authenticated
  WITH CHECK (
    subject = public.instructor_subject()
    AND author_id = auth.uid()
  );

CREATE POLICY student_notes_instructor_update ON public.student_notes
  FOR UPDATE TO authenticated
  USING (subject = public.instructor_subject())
  WITH CHECK (subject = public.instructor_subject());


-- ---------------------------------------------------------------------------
-- 5.6  tasks / task_assignees / task_attachments
--     Admin: full. Instructor: SELECT if assigned OR subject match OR general.
--     INSERT: any authenticated (anyone can create). UPDATE: creator, assignee,
--     or admin (admins covered by admin policy above; the instructor UPDATE
--     policy covers the other two).
-- ---------------------------------------------------------------------------
CREATE POLICY tasks_admin_all ON public.tasks
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY tasks_instructor_select ON public.tasks
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      created_by = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.task_assignees ta
         WHERE ta.task_id = tasks.id AND ta.staff_id = auth.uid()
      )
      OR subject IS NULL
      OR subject = public.instructor_subject()
    )
  );

CREATE POLICY tasks_authenticated_insert ON public.tasks
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

CREATE POLICY tasks_creator_or_assignee_update ON public.tasks
  FOR UPDATE TO authenticated
  USING (
    created_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.task_assignees ta
       WHERE ta.task_id = tasks.id AND ta.staff_id = auth.uid()
    )
  );


CREATE POLICY task_assignees_admin_all ON public.task_assignees
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY task_assignees_select_visible ON public.task_assignees
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
       WHERE t.id = task_assignees.task_id
         AND t.deleted_at IS NULL
         AND (
           t.created_by = auth.uid()
           OR t.subject IS NULL
           OR t.subject = public.instructor_subject()
           OR EXISTS (
             SELECT 1 FROM public.task_assignees ta2
              WHERE ta2.task_id = t.id AND ta2.staff_id = auth.uid()
           )
         )
    )
  );

CREATE POLICY task_assignees_creator_write ON public.task_assignees
  FOR ALL TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.tasks t
             WHERE t.id = task_assignees.task_id AND t.created_by = auth.uid())
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.tasks t
             WHERE t.id = task_assignees.task_id AND t.created_by = auth.uid())
  );


CREATE POLICY task_attachments_admin_all ON public.task_attachments
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY task_attachments_select_visible ON public.task_attachments
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
       WHERE t.id = task_attachments.task_id
         AND t.deleted_at IS NULL
         AND (
           t.created_by = auth.uid()
           OR t.subject IS NULL
           OR t.subject = public.instructor_subject()
           OR EXISTS (
             SELECT 1 FROM public.task_assignees ta
              WHERE ta.task_id = t.id AND ta.staff_id = auth.uid()
           )
         )
    )
  );

CREATE POLICY task_attachments_creator_or_assignee_write ON public.task_attachments
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.tasks t
       WHERE t.id = task_attachments.task_id
         AND (
           t.created_by = auth.uid()
           OR EXISTS (
             SELECT 1 FROM public.task_assignees ta
              WHERE ta.task_id = t.id AND ta.staff_id = auth.uid()
           )
         )
    )
  )
  WITH CHECK (
    uploaded_by = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.tasks t
       WHERE t.id = task_attachments.task_id
         AND (
           t.created_by = auth.uid()
           OR EXISTS (
             SELECT 1 FROM public.task_assignees ta
              WHERE ta.task_id = t.id AND ta.staff_id = auth.uid()
           )
         )
    )
  );


-- ---------------------------------------------------------------------------
-- 5.7  homeworks / homework_submissions — subject-scoped.
-- ---------------------------------------------------------------------------
CREATE POLICY homeworks_admin_all ON public.homeworks
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY homeworks_instructor_all ON public.homeworks
  FOR ALL TO authenticated
  USING (subject = public.instructor_subject())
  WITH CHECK (subject = public.instructor_subject());


CREATE POLICY homework_submissions_admin_all ON public.homework_submissions
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY homework_submissions_instructor_all ON public.homework_submissions
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.homeworks h
       WHERE h.id = homework_submissions.homework_id
         AND h.subject = public.instructor_subject()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.homeworks h
       WHERE h.id = homework_submissions.homework_id
         AND h.subject = public.instructor_subject()
    )
  );


-- ---------------------------------------------------------------------------
-- 5.8  camp_attendance_days / hours_entries — own rows only.
-- ---------------------------------------------------------------------------
CREATE POLICY camp_attendance_days_admin_all ON public.camp_attendance_days
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY camp_attendance_days_own ON public.camp_attendance_days
  FOR ALL TO authenticated
  USING (staff_id = auth.uid())
  WITH CHECK (staff_id = auth.uid());


CREATE POLICY hours_entries_admin_all ON public.hours_entries
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY hours_entries_own ON public.hours_entries
  FOR ALL TO authenticated
  USING (staff_id = auth.uid())
  WITH CHECK (staff_id = auth.uid());


-- ---------------------------------------------------------------------------
-- 5.9  hours_exports — instructors see own; admins see all and can export for anyone.
-- ---------------------------------------------------------------------------
CREATE POLICY hours_exports_admin_all ON public.hours_exports
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY hours_exports_own_select ON public.hours_exports
  FOR SELECT TO authenticated
  USING (staff_id = auth.uid());

CREATE POLICY hours_exports_own_insert ON public.hours_exports
  FOR INSERT TO authenticated
  WITH CHECK (staff_id = auth.uid() AND exported_by = auth.uid());


-- ---------------------------------------------------------------------------
-- 5.10  drive_sync_log / drive_permission_state — admin-only.
-- ---------------------------------------------------------------------------
CREATE POLICY drive_sync_log_admin_all ON public.drive_sync_log
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY drive_permission_state_admin_all ON public.drive_permission_state
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());


-- ============================================================================
-- 6. SEED
-- ============================================================================
INSERT INTO public.cohorts (year, is_current)
VALUES (2026, true);