-- Homework helpers (DECISIONS §8.6). supabase-js can't run a multi-statement
-- transaction, so these run as Postgres functions: each call is atomic.
-- SECURITY INVOKER (the default): the caller's RLS still applies, so
-- instructors can only create homework for their own subject and only
-- admins can change a student's subjects.

-- ---------------------------------------------------------------------------
-- create_homework: insert the homework + one submission row per eligible
-- student (active, current cohort, subject_a or subject_b = homework subject).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_homework(
  p_name            text,
  p_subject         subject,
  p_camp_id         uuid,
  p_assigned_at     date,
  p_due_at          date,
  p_grading_scheme  text
)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_id     uuid;
  v_cohort int;
BEGIN
  SELECT year INTO v_cohort FROM public.cohorts WHERE is_current = true;
  IF v_cohort IS NULL THEN
    RAISE EXCEPTION 'No current cohort';
  END IF;

  INSERT INTO public.homeworks
    (name, subject, camp_id, assigned_at, due_at, grading_scheme, created_by, updated_by)
  VALUES
    (p_name, p_subject, p_camp_id, p_assigned_at, p_due_at, p_grading_scheme, auth.uid(), auth.uid())
  RETURNING id INTO v_id;

  INSERT INTO public.homework_submissions (homework_id, student_id, created_by, updated_by)
  SELECT v_id, s.id, auth.uid(), auth.uid()
    FROM public.students s
   WHERE s.cohort_year = v_cohort
     AND s.is_active = true
     AND s.deleted_at IS NULL
     AND (s.subject_a = p_subject OR s.subject_b = p_subject);

  RETURN v_id;
END;
$$;

-- ---------------------------------------------------------------------------
-- set_student_subjects: admin changes a student's subject pair, then
-- backfills submission rows for the new subjects' *open* homeworks
-- (assigned_at <= today <= due_at, Israel date). Past-due homework is not
-- backfilled; rows for the old subject stay (historical truth).
-- Returns the number of rows backfilled.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_student_subjects(
  p_student_id uuid,
  p_subject_a  subject,
  p_subject_b  subject
)
RETURNS int
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_today  date := (now() AT TIME ZONE 'Asia/Jerusalem')::date;
  v_active boolean;
  v_count  int := 0;
BEGIN
  UPDATE public.students
     SET subject_a = p_subject_a,
         subject_b = p_subject_b,
         updated_by = auth.uid()
   WHERE id = p_student_id
     AND deleted_at IS NULL
  RETURNING is_active INTO v_active;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found or not permitted';
  END IF;

  IF v_active THEN
    INSERT INTO public.homework_submissions (homework_id, student_id, created_by, updated_by)
    SELECT h.id, p_student_id, auth.uid(), auth.uid()
      FROM public.homeworks h
     WHERE h.deleted_at IS NULL
       AND h.subject IN (p_subject_a, p_subject_b)
       AND h.assigned_at <= v_today
       AND h.due_at >= v_today
       AND NOT EXISTS (
         SELECT 1 FROM public.homework_submissions hs
          WHERE hs.homework_id = h.id
            AND hs.student_id = p_student_id
            AND hs.deleted_at IS NULL
       );
    GET DIAGNOSTICS v_count = ROW_COUNT;
  END IF;

  RETURN v_count;
END;
$$;

GRANT EXECUTE ON FUNCTION public.create_homework(text, subject, uuid, date, date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_student_subjects(uuid, subject, subject) TO authenticated;