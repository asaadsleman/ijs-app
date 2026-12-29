'use client'

import { useRouter } from 'next/navigation'

// Admin-only: switch whose hours are shown.
export function StaffPicker({
  staff,
  selected,
  month,
  myId,
}: {
  staff: { id: string; full_name: string; is_active: boolean }[]
  selected: string
  month: string
  myId: string
}) {
  const router = useRouter()
  return (
    <label className="flex items-center gap-2 text-sm">
      <span>הצגת שעות של:</span>
      <select
        className="h-8 rounded-lg border border-input bg-card px-2.5"
        value={selected}
        onChange={(e) => {
          const id = e.target.value
          router.push(id === myId ? `/hours?month=${month}` : `/hours?month=${month}&staff=${id}`)
        }}
      >
        {staff.map((s) => (
          <option key={s.id} value={s.id}>
            {s.id === myId ? `${s.full_name} (אני)` : s.full_name}
            {s.is_active ? '' : ' (לא פעיל)'}
          </option>
        ))}
      </select>
    </label>
  )
}