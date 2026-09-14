// src/lib/drive/operations.ts
import { getDriveClient } from "./client";
import { logDriveOp, type DriveEntity, type DriveOp } from "./log";

/**
 * Create a folder in Drive under `parentId`. Returns the new folder's ID.
 * Note: Drive permits duplicate folder names under the same parent — the
 * ID is the identity, not the name.
 */
export async function createDriveFolder(
  name: string,
  parentId: string,
  meta: { entityType: DriveEntity; entityId: string | null }
): Promise<string> {
  const drive = getDriveClient();
  try {
    const res = await drive.files.create({
      requestBody: {
        name,
        mimeType: "application/vnd.google-apps.folder",
        parents: [parentId],
      },
      fields: "id",
      supportsAllDrives: false,
    });
    const id = res.data.id;
    if (!id) throw new Error("Drive returned no folder ID");

    await logDriveOp({
      operation: "create_folder",
      entityType: meta.entityType,
      entityId: meta.entityId,
      driveFileId: id,
      status: "success",
    });
    return id;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logDriveOp({
      operation: "create_folder",
      entityType: meta.entityType,
      entityId: meta.entityId,
      driveFileId: null,
      status: "error",
      errorMessage: message,
    });
    throw err;
  }
}

/**
 * Move a file/folder to Drive trash. Used to clean up orphan folders
 * when a concurrent creation race is lost.
 */
export async function trashDriveFile(
  fileId: string,
  meta: { entityType: DriveEntity; entityId: string | null; operation?: DriveOp }
): Promise<void> {
  const drive = getDriveClient();
  const op = meta.operation ?? "trash_folder";
  try {
    await drive.files.update({
      fileId,
      requestBody: { trashed: true },
    });
    await logDriveOp({
      operation: op,
      entityType: meta.entityType,
      entityId: meta.entityId,
      driveFileId: fileId,
      status: "success",
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await logDriveOp({
      operation: op,
      entityType: meta.entityType,
      entityId: meta.entityId,
      driveFileId: fileId,
      status: "error",
      errorMessage: message,
    });
    throw err;
  }
}

/**
 * Sanitize a string for use as a Drive folder or file name.
 * Drive itself is quite permissive; we mainly strip control chars and
 * clamp length to keep folder names readable in the UI.
 */
export function sanitizeDriveName(input: string, maxLength = 120): string {
  const cleaned = input
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x1f\x7f]/g, "")
    .replace(/[\\/]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned.length > maxLength ? cleaned.slice(0, maxLength).trim() : cleaned;
}