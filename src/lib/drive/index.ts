// src/lib/drive/index.ts
export { getDriveClient, getRootFolderId, getDriveAccessToken } from "./client";
export {
  createDriveFolder,
  trashDriveFile,
  sanitizeDriveName,
} from "./operations";
export { logDriveOp } from "./log";
export type { DriveOp, DriveEntity } from "./log";
export {
  ensureCohortFolders,
  ensureCampFolder,
  ensureCampSubjectFolder,
  ensureTaskFolder,
} from "@/lib/drive/folders";
export type { CohortFolders, Subject } from "@/lib/drive/folders";