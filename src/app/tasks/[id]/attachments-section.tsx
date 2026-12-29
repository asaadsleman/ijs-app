'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { Download, Paperclip, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { startAttachmentUpload, finalizeAttachment, removeAttachment } from '@/lib/tasks/actions'
import type { TaskAttachment } from '@/lib/tasks/queries'

// Must match UPLOAD_CHUNK_BYTES in src/lib/drive/upload.ts (4 MiB).
const CHUNK_BYTES = 16 * 256 * 1024

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

async function uploadFile(
  taskId: string,
  file: File,
  onProgress: (fraction: number) => void
): Promise<void> {
  const start = await startAttachmentUpload({
    taskId,
    filename: file.name,
    mimeType: file.type,
    size: file.size,
  })
  if (!start.ok) throw new Error(start.error)

  let offset = 0
  let fileId: string | null = null
  while (fileId === null) {
    const chunk = file.slice(offset, Math.min(offset + CHUNK_BYTES, file.size))
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: {
        'x-upload-session': start.sessionUrl,
        'x-upload-offset': String(offset),
        'x-upload-total': String(file.size),
        'Content-Type': 'application/octet-stream',
      },
      body: chunk,
    })
    if (!res.ok) throw new Error('ההעלאה נכשלה')
    const json = (await res.json()) as { done: true; fileId: string } | { done: false; nextOffset: number }
    if (json.done) {
      fileId = json.fileId
    } else {
      if (json.nextOffset <= offset) throw new Error('ההעלאה נתקעה')
      offset = json.nextOffset
    }
    onProgress(fileId ? 1 : offset / file.size)
  }

  const fin = await finalizeAttachment({ taskId, driveFileId: fileId })
  if (!fin.ok) throw new Error(fin.error)
}

export function AttachmentsSection({
  taskId,
  attachments,
  canUpload,
  currentStaffId,
  canRemoveAny,
}: {
  taskId: string
  attachments: TaskAttachment[]
  canUpload: boolean
  currentStaffId: string
  canRemoveAny: boolean
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState<{ name: string; progress: number } | null>(null)
  const [pending, startTransition] = useTransition()

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    for (const file of Array.from(files)) {
      if (file.size === 0) {
        toast.error(`הקובץ ${file.name} ריק`)
        continue
      }
      setUploading({ name: file.name, progress: 0 })
      try {
        await uploadFile(taskId, file, (p) => setUploading({ name: file.name, progress: p }))
        toast.success(`${file.name} הועלה`)
      } catch (err) {
        toast.error(`${file.name}: ${err instanceof Error ? err.message : 'ההעלאה נכשלה'}`)
      }
    }
    setUploading(null)
    if (inputRef.current) inputRef.current.value = ''
    router.refresh()
  }

  const handleRemove = (att: TaskAttachment) => {
    if (!window.confirm(`להסיר את ${att.filename}? הקובץ יועבר לפח ב-Drive.`)) return
    startTransition(async () => {
      const res = await removeAttachment({ attachmentId: att.id })
      if (!res.ok) return void toast.error(res.error)
      toast.success('הקובץ הוסר')
      router.refresh()
    })
  }

  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <Paperclip className="size-4" />
          קבצים מצורפים
        </h2>
        {canUpload && (
          <>
            <input
              ref={inputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <Button
              variant="outline"
              disabled={uploading !== null}
              onClick={() => inputRef.current?.click()}
            >
              הוספת קבצים
            </Button>
          </>
        )}
      </div>

      {uploading && (
        <div className="space-y-1 rounded-lg border p-3 text-sm">
          <div>מעלה: {uploading.name}</div>
          <div className="h-2 overflow-hidden rounded bg-muted">
            <div
              className="h-full bg-primary transition-all"
              style={{ width: `${Math.round(uploading.progress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {attachments.length === 0 ? (
        <p className="text-sm text-muted-foreground">אין קבצים מצורפים.</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
          {attachments.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3 p-3 text-sm">
              <a
                href={`/api/attachments/${a.id}`}
                target="_blank"
                rel="noopener"
                className="min-w-0 truncate text-primary hover:underline"
              >
                {a.filename}
              </a>
              <div className="flex shrink-0 items-center gap-2 text-muted-foreground">
                <span>{formatSize(a.size_bytes)}</span>
                <a href={`/api/attachments/${a.id}?download=1`} aria-label="הורדה" className="hover:text-foreground">
                  <Download className="size-4" />
                </a>
                {(canRemoveAny || a.uploaded_by === currentStaffId) && (
                  <button
                    type="button"
                    aria-label="הסרה"
                    disabled={pending}
                    onClick={() => handleRemove(a)}
                    className="hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}