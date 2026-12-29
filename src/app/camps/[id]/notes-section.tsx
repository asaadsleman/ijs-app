'use client'

import { useState, useTransition } from 'react'
import { ChevronDown, ChevronLeft, Pencil, Trash2, X } from 'lucide-react'
import type { NoteSlot } from '@/lib/notes/queries'
import { upsertNote, softDeleteNote } from '@/lib/notes/actions'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { SubjectBadge } from '@/components/subject-badge'
import {
    Collapsible,
    CollapsibleContent,
    CollapsibleTrigger,
} from '@/components/ui/collapsible'

type Props = {
    campId: string
    slots: NoteSlot[]
    currentStaffId: string
    currentStaffIsAdmin: boolean
}

export function CampNotesSection({
    campId,
    slots,
    currentStaffId,
    currentStaffIsAdmin,
}: Props) {
    const toWrite = slots.filter((s) => !s.note)
    const written = slots.filter((s) => s.note)

    return (
        <section className="space-y-3" dir="rtl">
            <h2 className="text-lg font-semibold">הערות על תלמידים</h2>

            {slots.length === 0 ? (
                <p className="text-sm text-muted-foreground">אין תלמידים זמינים לקמפ זה</p>
            ) : (
                <>
                    <NotesGroup
                        title={`עדיין לכתוב (${toWrite.length})`}
                        slots={toWrite}
                        campId={campId}
                        currentStaffId={currentStaffId}
                        currentStaffIsAdmin={currentStaffIsAdmin}
                    />
                    <NotesGroup
                        title={`נכתבו (${written.length})`}
                        slots={written}
                        campId={campId}
                        currentStaffId={currentStaffId}
                        currentStaffIsAdmin={currentStaffIsAdmin}
                    />
                </>
            )}
        </section>
    )
}

function NotesGroup({
    title,
    slots,
    campId,
    currentStaffId,
    currentStaffIsAdmin,
}: {
    title: string
    slots: NoteSlot[]
    campId: string
    currentStaffId: string
    currentStaffIsAdmin: boolean
}) {
    const [open, setOpen] = useState(false)
    if (slots.length === 0) return null

    return (
        <Collapsible open={open} onOpenChange={setOpen}>
            <CollapsibleTrigger className="flex h-11 w-full items-center justify-between rounded-xl border bg-card px-4 py-2 text-sm font-medium shadow-sm transition-colors hover:bg-primary/5">
                <span>{title}</span>
                {open ? <ChevronDown className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            </CollapsibleTrigger>
            <CollapsibleContent className="mt-2 space-y-2">
                {slots.map((slot) => (
                    <NoteSlotRow
                        key={`${slot.studentId}:${slot.subject}`}
                        slot={slot}
                        campId={campId}
                        currentStaffId={currentStaffId}
                        currentStaffIsAdmin={currentStaffIsAdmin}
                    />
                ))}
            </CollapsibleContent>
        </Collapsible>
    )
}

function NoteSlotRow({
    slot,
    campId,
    currentStaffId,
    currentStaffIsAdmin,
}: {
    slot: NoteSlot
    campId: string
    currentStaffId: string
    currentStaffIsAdmin: boolean
}) {
    const [editing, setEditing] = useState(false)
    const [body, setBody] = useState(slot.note?.body ?? '')
    const [pending, startTransition] = useTransition()
    const [error, setError] = useState<string | null>(null)

    const canEdit =
        !slot.note || currentStaffIsAdmin || slot.note.authorId === currentStaffId

    const studentName = `${slot.firstName} ${slot.lastName}`

    const handleSave = () => {
        setError(null)
        if (body.trim().length === 0) {
            setError('נדרש תוכן')
            return
        }
        startTransition(async () => {
            try {
                await upsertNote({
                    studentId: slot.studentId,
                    campId,
                    subject: slot.subject,
                    body: body.trim(),
                })
                setEditing(false)
            } catch (e) {
                setError(e instanceof Error ? e.message : 'שגיאה בשמירה')
            }
        })
    }

    const handleDelete = () => {
        if (!slot.note) return
        if (!confirm('למחוק את ההערה?')) return
        startTransition(async () => {
            try {
                await softDeleteNote({ noteId: slot.note!.id })
                setBody('')
                setEditing(false)
            } catch (e) {
                setError(e instanceof Error ? e.message : 'שגיאה במחיקה')
            }
        })
    }

    const handleCancel = () => {
        setBody(slot.note?.body ?? '')
        setEditing(false)
        setError(null)
    }

    return (
        <div className="rounded-xl border bg-card p-3 shadow-sm">
            <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{studentName}</span>
                        <SubjectBadge subject={slot.subject} />
                    </div>
                    {!editing && (
                        <div className="mt-1 text-sm text-muted-foreground">
                            {slot.note ? (
                                <p className="whitespace-pre-wrap wrap-break-words">{slot.note.body}</p>
                            ) : (
                                <p className="italic">לא נכתבה הערה</p>
                            )}
                        </div>
                    )}
                </div>
                {!editing && canEdit && (
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setEditing(true)}
                        aria-label={slot.note ? 'ערוך' : 'כתוב הערה'}
                    >
                        <Pencil className="h-4 w-4" />
                    </Button>
                )}
            </div>

            {editing && (
                <div className="mt-2 space-y-2">
                    <Textarea
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        placeholder="כתוב הערה…"
                        rows={4}
                        disabled={pending}
                        autoFocus
                    />
                    {error && <p className="text-sm text-destructive">{error}</p>}
                    <div className="flex flex-wrap items-center gap-2">
                        <Button size="sm" onClick={handleSave} disabled={pending}>
                            שמור
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={handleCancel}
                            disabled={pending}
                        >
                            <X className="ml-1 h-4 w-4" />
                            ביטול
                        </Button>
                        {slot.note && (
                            <Button
                                size="sm"
                                variant="ghost"
                                className="mr-auto text-destructive"
                                onClick={handleDelete}
                                disabled={pending}
                            >
                                <Trash2 className="ml-1 h-4 w-4" />
                                מחק
                            </Button>
                        )}
                    </div>
                </div>
            )}
        </div>
    )
}