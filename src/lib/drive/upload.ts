// Resumable uploads into Drive, in chunks small enough for Vercel's 4.5 MB
// request-body limit. Flow (see DECISIONS §6):
//   1. server action starts a session  → startResumableUpload()
//   2. browser POSTs each chunk to /api/upload → uploadChunk() forwards it
//   3. server action records the finished file in the DB
// Server-only.
import { getDriveAccessToken } from "./client";

// Must be a multiple of 256 KiB (Drive requirement) and stay under 4.5 MB.
export const UPLOAD_CHUNK_BYTES = 16 * 256 * 1024; // 4 MiB

const FILE_FIELDS = "id,name,mimeType,size,parents,webViewLink";

export async function startResumableUpload(opts: {
  name: string;
  mimeType: string;
  size: number;
  parentId: string;
}): Promise<string> {
  const token = await getDriveAccessToken();
  const res = await fetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${FILE_FIELDS}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json; charset=UTF-8",
        "X-Upload-Content-Type": opts.mimeType,
        "X-Upload-Content-Length": String(opts.size),
      },
      body: JSON.stringify({ name: opts.name, parents: [opts.parentId] }),
    }
  );
  const location = res.headers.get("location");
  if (!res.ok || !location) {
    throw new Error(`Drive refused the upload session (${res.status}): ${await res.text()}`);
  }
  return location;
}

/** Only forward chunks to genuine Drive upload sessions (no open proxy). */
export function isDriveSessionUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return (
      u.protocol === "https:" &&
      u.hostname === "www.googleapis.com" &&
      u.pathname === "/upload/drive/v3/files" &&
      u.searchParams.get("uploadType") === "resumable" &&
      u.searchParams.has("upload_id")
    );
  } catch {
    return false;
  }
}

export type ChunkResult =
  | { done: false; nextOffset: number }
  | { done: true; fileId: string };

export async function uploadChunk(opts: {
  sessionUrl: string;
  chunk: ArrayBuffer;
  offset: number;
  total: number;
}): Promise<ChunkResult> {
  const end = opts.offset + opts.chunk.byteLength - 1;
  const res = await fetch(opts.sessionUrl, {
    method: "PUT",
    headers: {
      "Content-Length": String(opts.chunk.byteLength),
      "Content-Range": `bytes ${opts.offset}-${end}/${opts.total}`,
    },
    body: opts.chunk,
  });

  if (res.status === 308) {
    // "Range: bytes=0-N" → next byte to send is N+1 (header absent = nothing stored yet).
    const range = res.headers.get("range");
    const last = range ? Number(range.split("-")[1]) : -1;
    return { done: false, nextOffset: last + 1 };
  }
  if (res.ok) {
    const file = (await res.json()) as { id?: string };
    if (!file.id) throw new Error("Drive finished the upload but returned no file ID");
    return { done: true, fileId: file.id };
  }
  throw new Error(`Drive chunk upload failed (${res.status}): ${await res.text()}`);
}