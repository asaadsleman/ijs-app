'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import { downloadExport } from './export-form'

// "Download again" for the history list — same fetch-then-save flow.
export function DownloadExportLink({ id }: { id: string }) {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true)
        const res = await downloadExport(id)
        setBusy(false)
        if (!res.ok) toast.error(res.error)
      }}
      className="flex shrink-0 items-center gap-1 text-primary hover:underline disabled:opacity-50"
    >
      <Download className="size-4" />
      {busy ? 'מוריד…' : 'הורדה'}
    </button>
  )
}