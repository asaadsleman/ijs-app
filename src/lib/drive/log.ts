// src/lib/drive/log.ts
import { createAdminClient } from "@/lib/supabase/admin";

export type DriveOp =
  | "create_folder"
  | "trash_folder"
  | "trash_orphan_folder"
  | "upload_file"
  | "delete_file"
  | "update_permission";

export type DriveEntity =
  | "cohort"
  | "cohort_photos"
  | "cohort_student_photos"
  | "cohort_staff_photos"
  | "cohort_camps"
  | "cohort_general"
  | "camp"
  | "camp_subject_folder"
  | "task"
  | "task_attachment"
  | "student_photo"
  | "staff_photo";

interface LogParams {
  operation: DriveOp;
  entityType: DriveEntity;
  entityId: string | null;
  driveFileId: string | null;
  status: "success" | "error";
  errorMessage?: string;
}

/**
 * Fire-and-forget-style log write. We `await` for correctness but swallow
 * failures — logging must never break the caller. Errors go to stderr instead.
 */
export async function logDriveOp(params: LogParams): Promise<void> {
  try {
    const admin = createAdminClient();
    const { error } = await admin.from("drive_sync_log").insert({
      operation: params.operation,
      entity_type: params.entityType,
      entity_id: params.entityId,
      drive_file_id: params.driveFileId,
      status: params.status,
      error_message: params.errorMessage ?? null,
    });
    if (error) {
      console.error("[drive_sync_log] insert failed:", error.message);
    }
  } catch (err) {
    console.error("[drive_sync_log] unexpected failure:", err);
  }
}