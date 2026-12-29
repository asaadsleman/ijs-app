// POST /api/upload — forwards one chunk of a resumable Drive upload.
// The browser splits files into UPLOAD_CHUNK_BYTES pieces so every request
// stays under Vercel's 4.5 MB body limit; there is no overall size limit.
// Sessions are opened by the startAttachmentUpload server action.
import { NextResponse } from 'next/server'
import { getCurrentStaff } from '@/lib/auth/current-staff'
import { isDriveSessionUrl, uploadChunk, UPLOAD_CHUNK_BYTES } from '@/lib/drive/upload'

export const maxDuration = 60

export async function POST(request: Request) {
  const me = await getCurrentStaff()
  if (!me || !me.isActive) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const sessionUrl = request.headers.get('x-upload-session') ?? ''
  const offset = Number(request.headers.get('x-upload-offset'))
  const total = Number(request.headers.get('x-upload-total'))
  if (!isDriveSessionUrl(sessionUrl) || !Number.isSafeInteger(offset) || !Number.isSafeInteger(total) || offset < 0 || total <= 0) {
    return NextResponse.json({ error: 'bad request' }, { status: 400 })
  }

  const chunk = await request.arrayBuffer()
  if (chunk.byteLength === 0 || chunk.byteLength > UPLOAD_CHUNK_BYTES || offset + chunk.byteLength > total) {
    return NextResponse.json({ error: 'bad chunk' }, { status: 400 })
  }

  try {
    const result = await uploadChunk({ sessionUrl, chunk, offset, total })
    return NextResponse.json(result)
  } catch (err) {
    console.error('[api/upload]', err)
    return NextResponse.json({ error: 'drive upload failed' }, { status: 502 })
  }
}