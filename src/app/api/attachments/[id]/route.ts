// GET /api/attachments/[id] — streams a task attachment from Drive.
// RLS decides whether the viewer may see it; staff don't need Drive access.
// Streaming responses aren't subject to Vercel's response-size limit.
import { Readable } from 'node:stream'
import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getDriveClient } from '@/lib/drive'

export const maxDuration = 300

export async function GET(request: Request, ctx: RouteContext<'/api/attachments/[id]'>) {
  const { id } = await ctx.params
  const supabase = await createClient()
  const { data: att } = await supabase
    .from('task_attachments')
    .select('drive_file_id, filename, mime_type, size_bytes')
    .eq('id', id)
    .maybeSingle()
  if (!att) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const res = await getDriveClient().files.get(
    { fileId: att.drive_file_id, alt: 'media' },
    { responseType: 'stream' }
  )

  // Only show types the browser renders safely; everything else (HTML, SVG,
  // unknown) is forced to download so it can't run script on our origin.
  const mime = (att.mime_type || '').toLowerCase()
  const safeInline =
    mime === 'application/pdf' ||
    mime === 'text/plain' ||
    (mime.startsWith('image/') && mime !== 'image/svg+xml') ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/')
  const download = !safeInline || new URL(request.url).searchParams.get('download') === '1'
  const encoded = encodeURIComponent(att.filename)
  return new Response(Readable.toWeb(res.data as Readable) as ReadableStream, {
    headers: {
      'Content-Type': att.mime_type || 'application/octet-stream',
      ...(att.size_bytes ? { 'Content-Length': String(att.size_bytes) } : {}),
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encoded}`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  })
}