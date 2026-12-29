-- Fix: the original tasks / task_assignees / task_attachments policies query
-- each other's tables directly (tasks → task_assignees → tasks …), which
-- Postgres rejects with "infinite recursion detected in policy".
--
-- Replace the cross-table subqueries with SECURITY DEFINER helpers (they read
-- the tables without RLS, so there is no recursion). This is the
-- can_see_task() refactor anticipated in DECISIONS §9.
--
-- Rules (unchanged in meaning, plus assignees may now edit the assignee list):
--   see a task : admin, creator, assignee, general task (subject IS NULL),
--                or task subject = viewer's instructor subject
--   edit a task: admin, creator, or assignee
--   soft-delete: creator or admin — enforced in the server action

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_task_assignee(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.task_assignees
     WHERE task_id = p_task_id AND staff_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.can_see_task(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
     WHERE t.id = p_task_id
       AND t.deleted_at IS NULL
       AND (
         public.is_admin()
         OR t.created_by = auth.uid()
         OR t.subject IS NULL
         OR t.subject = public.instructor_subject()
         OR public.is_task_assignee(t.id)
       )
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit_task(p_task_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.tasks t
     WHERE t.id = p_task_id
       AND t.deleted_at IS NULL
       AND (
         public.is_admin()
         OR t.created_by = auth.uid()
         OR public.is_task_assignee(t.id)
       )
  );
$$;

GRANT EXECUTE ON FUNCTION public.is_task_assignee(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_see_task(uuid)     TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_edit_task(uuid)    TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- tasks
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS tasks_instructor_select ON public.tasks;
CREATE POLICY tasks_instructor_select ON public.tasks
  FOR SELECT TO authenticated
  USING (
    deleted_at IS NULL
    AND (
      created_by = auth.uid()
      OR subject IS NULL
      OR subject = public.instructor_subject()
      OR public.is_task_assignee(id)
    )
  );

DROP POLICY IF EXISTS tasks_creator_or_assignee_update ON public.tasks;
CREATE POLICY tasks_creator_or_assignee_update ON public.tasks
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR public.is_task_assignee(id))
  WITH CHECK (created_by = auth.uid() OR public.is_task_assignee(id));

-- ---------------------------------------------------------------------------
-- task_assignees
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS task_assignees_select_visible ON public.task_assignees;
CREATE POLICY task_assignees_select_visible ON public.task_assignees
  FOR SELECT TO authenticated
  USING (public.can_see_task(task_id));

DROP POLICY IF EXISTS task_assignees_creator_write ON public.task_assignees;
CREATE POLICY task_assignees_editor_write ON public.task_assignees
  FOR ALL TO authenticated
  USING (public.can_edit_task(task_id))
  WITH CHECK (public.can_edit_task(task_id));

-- ---------------------------------------------------------------------------
-- task_attachments
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS task_attachments_select_visible ON public.task_attachments;
CREATE POLICY task_attachments_select_visible ON public.task_attachments
  FOR SELECT TO authenticated
  USING (public.can_see_task(task_id));

DROP POLICY IF EXISTS task_attachments_creator_or_assignee_write ON public.task_attachments;
CREATE POLICY task_attachments_editor_write ON public.task_attachments
  FOR ALL TO authenticated
  USING (public.can_edit_task(task_id))
  WITH CHECK (uploaded_by = auth.uid() AND public.can_edit_task(task_id));