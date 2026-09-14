// src/lib/drive/folders.ts
import { createAdminClient } from "@/lib/supabase/admin";
import { getRootFolderId } from "./client";
import {
  createDriveFolder,
  sanitizeDriveName,
  trashDriveFile,
} from "./operations";
import type { DriveEntity } from "./log";

export type Subject = "chemistry" | "math" | "physics" | "cs";

export interface CohortFolders {
  drive_folder_id: string;
  photos_folder_id: string;
  student_photos_folder_id: string;
  staff_photos_folder_id: string;
  camps_folder_id: string;
  general_folder_id: string;
}

// -----------------------------------------------------------------------------
// Cohort folders — /ijst/{year}/ and its five subfolders
// -----------------------------------------------------------------------------

/**
 * Ensure the full cohort folder tree exists for `year` and return all six IDs.
 * Creates only what's missing; safe to call on every request.
 */
export async function ensureCohortFolders(year: number): Promise<CohortFolders> {
  const admin = createAdminClient();

  const { data: row, error } = await admin
    .from("cohorts")
    .select(
      "drive_folder_id, photos_folder_id, student_photos_folder_id, staff_photos_folder_id, camps_folder_id, general_folder_id"
    )
    .eq("year", year)
    .single();

  if (error || !row) {
    throw new Error(`Cohort ${year} not found in DB: ${error?.message ?? "no row"}`);
  }

  // Fast path: everything cached.
  if (
    row.drive_folder_id &&
    row.photos_folder_id &&
    row.student_photos_folder_id &&
    row.staff_photos_folder_id &&
    row.camps_folder_id &&
    row.general_folder_id
  ) {
    return row as CohortFolders;
  }

  // 1. Cohort root: /ijst/{year}/
  const rootId = row.drive_folder_id
    ? row.drive_folder_id
    : await createAndCacheCohortColumn(
        year,
        "drive_folder_id",
        String(year),
        getRootFolderId(),
        "cohort"
      );

  // 2. photos/
  const photosId = row.photos_folder_id
    ? row.photos_folder_id
    : await createAndCacheCohortColumn(
        year,
        "photos_folder_id",
        "photos",
        rootId,
        "cohort_photos"
      );

  // 3. photos/students/ and photos/staff/ (parallel — independent siblings)
  const [studentPhotosId, staffPhotosId] = await Promise.all([
    row.student_photos_folder_id ??
      createAndCacheCohortColumn(
        year,
        "student_photos_folder_id",
        "students",
        photosId,
        "cohort_student_photos"
      ),
    row.staff_photos_folder_id ??
      createAndCacheCohortColumn(
        year,
        "staff_photos_folder_id",
        "staff",
        photosId,
        "cohort_staff_photos"
      ),
  ]);

  // 4. camps/ and general/ (parallel — independent of photos subtree)
  const [campsId, generalId] = await Promise.all([
    row.camps_folder_id ??
      createAndCacheCohortColumn(
        year,
        "camps_folder_id",
        "camps",
        rootId,
        "cohort_camps"
      ),
    row.general_folder_id ??
      createAndCacheCohortColumn(
        year,
        "general_folder_id",
        "general",
        rootId,
        "cohort_general"
      ),
  ]);

  return {
    drive_folder_id: rootId,
    photos_folder_id: photosId,
    student_photos_folder_id: studentPhotosId,
    staff_photos_folder_id: staffPhotosId,
    camps_folder_id: campsId,
    general_folder_id: generalId,
  };
}

/**
 * Type-safe list of cohort columns we lazily populate. Keeping this narrow
 * gives us autocomplete on the .update() call below.
 */
type CohortFolderColumn =
  | "drive_folder_id"
  | "photos_folder_id"
  | "student_photos_folder_id"
  | "staff_photos_folder_id"
  | "camps_folder_id"
  | "general_folder_id";

async function createAndCacheCohortColumn(
  year: number,
  column: CohortFolderColumn,
  folderName: string,
  parentDriveId: string,
  entityType: DriveEntity
): Promise<string> {
  const admin = createAdminClient();

  const newId = await createDriveFolder(folderName, parentDriveId, {
    entityType,
    entityId: String(year),
  });

  // Conditional update: only claim the slot if it's still empty.
  const { data: updated } = await admin
    .from("cohorts")
    .update({ [column]: newId })
    .eq("year", year)
    .is(column, null)
    .select(column)
    .maybeSingle();

  const claimedId = (updated as Record<string, string> | null)?.[column];
  if (claimedId === newId) return newId;

  // Race lost — someone else populated the column while we were creating.
  await trashDriveFile(newId, {
    entityType,
    entityId: String(year),
    operation: "trash_orphan_folder",
  });

  const { data: winner } = await admin
    .from("cohorts")
    .select(column)
    .eq("year", year)
    .single();

  const winnerId = (winner as Record<string, string> | null)?.[column];
  if (!winnerId) {
    throw new Error(
      `Cohort ${year} column ${column}: race resolution failed — no winner`
    );
  }
  return winnerId;
}

// -----------------------------------------------------------------------------
// Camp folder — /ijst/{year}/camps/{YYYY-MM Camp Name}/
// -----------------------------------------------------------------------------

export async function ensureCampFolder(campId: string): Promise<string> {
  const admin = createAdminClient();

  const { data: camp, error } = await admin
    .from("camps")
    .select("id, name, start_date, cohort_year, drive_folder_id")
    .eq("id", campId)
    .is("deleted_at", null)
    .single();

  if (error || !camp) throw new Error(`Camp ${campId} not found: ${error?.message}`);
  if (camp.drive_folder_id) return camp.drive_folder_id;

  const cohort = await ensureCohortFolders(camp.cohort_year);

  const start = new Date(camp.start_date);
  const yyyy = start.getUTCFullYear();
  const mm = String(start.getUTCMonth() + 1).padStart(2, "0");
  const folderName = sanitizeDriveName(`${yyyy}-${mm} ${camp.name}`);

  const newId = await createDriveFolder(folderName, cohort.camps_folder_id, {
    entityType: "camp",
    entityId: camp.id,
  });

  const { data: updated } = await admin
    .from("camps")
    .update({ drive_folder_id: newId })
    .eq("id", camp.id)
    .is("drive_folder_id", null)
    .select("drive_folder_id")
    .maybeSingle();

  if (updated?.drive_folder_id === newId) return newId;

  await trashDriveFile(newId, {
    entityType: "camp",
    entityId: camp.id,
    operation: "trash_orphan_folder",
  });

  const { data: winner } = await admin
    .from("camps")
    .select("drive_folder_id")
    .eq("id", camp.id)
    .single();
  if (!winner?.drive_folder_id) {
    throw new Error(`Camp ${camp.id}: race resolution failed — no winner`);
  }
  return winner.drive_folder_id;
}

// -----------------------------------------------------------------------------
// Camp-subject folder — /ijst/{year}/camps/{camp}/{subject}/
// Uses camp_subject_folders table with UNIQUE(camp_id, subject).
// -----------------------------------------------------------------------------

export async function ensureCampSubjectFolder(
  campId: string,
  subject: Subject
): Promise<string> {
  const admin = createAdminClient();

  const { data: existing } = await admin
    .from("camp_subject_folders")
    .select("drive_folder_id")
    .eq("camp_id", campId)
    .eq("subject", subject)
    .maybeSingle();

  if (existing?.drive_folder_id) return existing.drive_folder_id;

  const campFolderId = await ensureCampFolder(campId);

  const newId = await createDriveFolder(subject, campFolderId, {
    entityType: "camp_subject_folder",
    entityId: `${campId}:${subject}`,
  });

  const { data: inserted, error: insertErr } = await admin
    .from("camp_subject_folders")
    .insert({ camp_id: campId, subject, drive_folder_id: newId })
    .select("drive_folder_id")
    .single();

  if (!insertErr && inserted?.drive_folder_id) return inserted.drive_folder_id;

  // Race: unique constraint on (camp_id, subject) fired. Clean up + return winner.
  await trashDriveFile(newId, {
    entityType: "camp_subject_folder",
    entityId: `${campId}:${subject}`,
    operation: "trash_orphan_folder",
  });

  const { data: winner } = await admin
    .from("camp_subject_folders")
    .select("drive_folder_id")
    .eq("camp_id", campId)
    .eq("subject", subject)
    .single();
  if (!winner?.drive_folder_id) {
    throw new Error(
      `camp_subject_folder ${campId}:${subject}: race resolution failed — insert error was: ${insertErr?.message}`
    );
  }
  return winner.drive_folder_id;
}

// -----------------------------------------------------------------------------
// Task folder — parent depends on task's associations:
//   - camp_id + subject → camp-subject folder
//   - camp_id only      → camp folder
//   - neither           → cohort general/ folder
//
// NOTE: this placement is a v1 default not specified in DECISIONS §6.
// Change here if the team wants a different layout — no other code depends
// on where task folders live, only on tasks.drive_folder_id.
// -----------------------------------------------------------------------------

export async function ensureTaskFolder(taskId: string): Promise<string> {
  const admin = createAdminClient();

  const { data: task, error } = await admin
    .from("tasks")
    .select("id, title, camp_id, subject, drive_folder_id, created_at")
    .eq("id", taskId)
    .is("deleted_at", null)
    .single();

  if (error || !task) throw new Error(`Task ${taskId} not found: ${error?.message}`);
  if (task.drive_folder_id) return task.drive_folder_id;

  // Resolve parent folder.
  let parentDriveId: string;
  if (task.camp_id && task.subject) {
    parentDriveId = await ensureCampSubjectFolder(task.camp_id, task.subject as Subject);
  } else if (task.camp_id) {
    parentDriveId = await ensureCampFolder(task.camp_id);
  } else {
    // No camp → drop into current cohort's general/ folder.
    const { data: currentCohort, error: cohortErr } = await admin
      .from("cohorts")
      .select("year")
      .eq("is_current", true)
      .single();
    if (cohortErr || !currentCohort) {
      throw new Error(`No current cohort set — cannot place general task folder`);
    }
    const cohort = await ensureCohortFolders(currentCohort.year);
    parentDriveId = cohort.general_folder_id;
  }

  const folderName = sanitizeDriveName(`Task - ${task.title}`);

  const newId = await createDriveFolder(folderName, parentDriveId, {
    entityType: "task",
    entityId: task.id,
  });

  const { data: updated } = await admin
    .from("tasks")
    .update({ drive_folder_id: newId })
    .eq("id", task.id)
    .is("drive_folder_id", null)
    .select("drive_folder_id")
    .maybeSingle();

  if (updated?.drive_folder_id === newId) return newId;

  await trashDriveFile(newId, {
    entityType: "task",
    entityId: task.id,
    operation: "trash_orphan_folder",
  });

  const { data: winner } = await admin
    .from("tasks")
    .select("drive_folder_id")
    .eq("id", task.id)
    .single();
  if (!winner?.drive_folder_id) {
    throw new Error(`Task ${task.id}: race resolution failed — no winner`);
  }
  return winner.drive_folder_id;
}