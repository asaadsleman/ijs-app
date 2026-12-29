/**
 * Annual student roster import.
 *
 * Usage:
 *   pnpm tsx scripts/import-students.ts --file <path.csv> --cohort-year 2026 [--dry-run]
 *
 * Semantics (per DECISIONS.md):
 *   - Match key: (first_name, last_name, normalized phone) within the target cohort_year.
 *   - New CSV rows       → INSERT.
 *   - Matching rows      → UPDATE if any field differs; report as unchanged otherwise.
 *   - Rows in DB but not in CSV → set is_active = false (soft-deactivate). No hard delete.
 *   - Phone is mandatory (identity). Missing phone kicks the row and aborts the whole run.
 *   - The cohorts row for the target year must already exist (fail loud if not).
 *   - Emits students-photo-report-<year>-<stamp>.csv listing rows that had a תמונה value,
 *     with the newly-known student_id for later reconciliation.
 *
 * The script uses the service-role admin client — bypasses RLS, no auth.uid(). staff FK
 * columns (created_by/updated_by) are left NULL, which is why they were made nullable in §7.
 *
 * If aliases misbehave under tsx, replace the '../src/lib/...' import with an absolute path.
 */

import './load-env';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import Papa from 'papaparse';
import { createAdminClient } from '../src/lib/supabase/admin';

// ---------------------------------------------------------------------------
// CSV column headers (exact, trimmed). Fail loud if any are missing.
// ---------------------------------------------------------------------------
const COL = {
    birthDate: 'תאריך לידה',
    city: 'יישוב',
    lastName: 'שם משפחה',
    firstName: 'שם פרטי',
    phone: 'טלפון נייד',
    email: 'מייל',
    school: 'בית ספר',
    healthNotes: 'הערה למצב בריאותי',
    isActive: 'פעיל.ה',
    photo: 'תמונה',
    importantInfo: 'מידע שחשוב להכיר ולזכור (דגן/נגה)',
    otherPrograms: 'לוקח.ת חלק בתכנית אחרת / נבחרות נוספות',
    gender: 'מגדר',
    subjectA: 'מקצוע A',
    subjectB: 'מקצוע B',
} as const;

const REQUIRED_HEADERS = Object.values(COL);

// ---------------------------------------------------------------------------
// Enum mappings (Hebrew CSV → DB enum values).
// ---------------------------------------------------------------------------
type Gender = 'male' | 'female' | 'other' | 'prefer_not_to_say';
type Subject = 'chemistry' | 'math' | 'physics' | 'cs';

const GENDER: Record<string, Gender> = {
    זכר: 'male',
    נקבה: 'female',
    אחר: 'other',
};

const SUBJECT: Record<string, Subject> = {
    כימיה: 'chemistry',
    מתמטיקה: 'math',
    פיזיקה: 'physics',
    'מדעי המחשב': 'cs',
};

// ---------------------------------------------------------------------------
// Normalizers.
// ---------------------------------------------------------------------------
function normalizePhone(input: string): string {
    const digits = input.replace(/\D/g, '');
    // Spreadsheets frequently strip a leading zero from Israeli mobile numbers.
    if (digits.length === 9 && digits.startsWith('5')) return '0' + digits;
    return digits;
}

function parseDate(input: string): string | null {
    const t = input.trim();
    if (!t) return null;
    const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!m) return null;
    const [, d, mo, y] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function parseActive(input: string): boolean {
    return input.trim().toUpperCase() === 'TRUE';
}

function opt(s: string | undefined): string | null {
    if (s == null) return null;
    const t = s.trim();
    return t === '' ? null : t;
}

function matchKey(first: string, last: string, phone: string): string {
    return `${first.trim()}|${last.trim()}|${phone}`;
}

// ---------------------------------------------------------------------------
// Normalized row type.
// ---------------------------------------------------------------------------
type NormalizedRow = {
    rowNum: number;
    first_name: string;
    last_name: string;
    phone: string;
    email: string | null;
    gender: Gender;
    birth_date: string | null;
    city: string | null;
    school: string | null;
    health_notes: string | null;
    other_programs: string | null;
    important_info: string | null;
    subject_a: Subject;
    subject_b: Subject;
    is_active: boolean;
    photo_filename: string | null;
};

function normalizeRow(
    raw: Record<string, string>,
    rowNum: number,
): { ok: true; row: NormalizedRow } | { ok: false; errors: string[] } {
    const errors: string[] = [];

    const firstName = (raw[COL.firstName] ?? '').trim();
    const lastName = (raw[COL.lastName] ?? '').trim();
    const phoneRaw = (raw[COL.phone] ?? '').trim();
    const subjectARaw = (raw[COL.subjectA] ?? '').trim();
    const subjectBRaw = (raw[COL.subjectB] ?? '').trim();

    if (!firstName) errors.push('שם פרטי חסר');
    if (!lastName) errors.push('שם משפחה חסר');
    if (!phoneRaw) errors.push('טלפון חסר — חובה לצורך זיהוי');

    const phone = phoneRaw ? normalizePhone(phoneRaw) : '';

    const subject_a = SUBJECT[subjectARaw];
    const subject_b = SUBJECT[subjectBRaw];
    if (!subject_a) errors.push(`מקצוע A לא מזוהה: "${subjectARaw}"`);
    if (!subject_b) errors.push(`מקצוע B לא מזוהה: "${subjectBRaw}"`);
    if (subject_a && subject_b && subject_a === subject_b) {
        errors.push('מקצוע A ומקצוע B חייבים להיות שונים');
    }

    const genderRaw = (raw[COL.gender] ?? '').trim();
    const gender: Gender = GENDER[genderRaw] ?? 'prefer_not_to_say';

    const birthDateRaw = (raw[COL.birthDate] ?? '').trim();
    const birth_date = parseDate(birthDateRaw);
    if (birthDateRaw && !birth_date) {
        errors.push(
            `תאריך לידה בפורמט לא תקין: "${birthDateRaw}" (נדרש DD.M.YYYY)`,
        );
    }

    if (errors.length > 0) return { ok: false, errors };

    return {
        ok: true,
        row: {
            rowNum,
            first_name: firstName,
            last_name: lastName,
            phone,
            email: opt(raw[COL.email]),
            gender,
            birth_date,
            city: opt(raw[COL.city]),
            school: opt(raw[COL.school]),
            health_notes: opt(raw[COL.healthNotes]),
            other_programs: opt(raw[COL.otherPrograms]),
            important_info: opt(raw[COL.importantInfo]),
            subject_a: subject_a!,
            subject_b: subject_b!,
            is_active: parseActive(raw[COL.isActive] ?? ''),
            photo_filename: opt(raw[COL.photo]),
        },
    };
}

// ---------------------------------------------------------------------------
// DB payload builders + diff.
// ---------------------------------------------------------------------------
function rowToDbInsert(r: NormalizedRow, cohortYear: number) {
    return {
        first_name: r.first_name,
        last_name: r.last_name,
        phone: r.phone,
        email: r.email,
        gender: r.gender,
        birth_date: r.birth_date,
        city: r.city,
        school: r.school,
        health_notes: r.health_notes,
        other_programs: r.other_programs,
        important_info: r.important_info,
        subject_a: r.subject_a,
        subject_b: r.subject_b,
        is_active: r.is_active,
        cohort_year: cohortYear,
    };
}

function rowToDbUpdate(r: NormalizedRow) {
    const payload = rowToDbInsert(r, /* cohort_year unused */ 0);
    // Never migrate cohort_year via update.
    const { cohort_year: _cy, ...rest } = payload;
    return rest;
}

const COMPARE_FIELDS = [
    'first_name',
    'last_name',
    'phone',
    'email',
    'gender',
    'birth_date',
    'city',
    'school',
    'health_notes',
    'other_programs',
    'important_info',
    'subject_a',
    'subject_b',
    'is_active',
] as const;

type CompareField = (typeof COMPARE_FIELDS)[number];

function computeDiff(
    existing: Record<string, unknown>,
    row: NormalizedRow,
): Record<string, [unknown, unknown]> {
    const diff: Record<string, [unknown, unknown]> = {};
    for (const f of COMPARE_FIELDS) {
        const a = existing[f] ?? null;
        const b = (row as unknown as Record<CompareField, unknown>)[f] ?? null;
        if (a !== b) diff[f] = [a, b];
    }
    return diff;
}

// ---------------------------------------------------------------------------
// Photo report writer.
// ---------------------------------------------------------------------------
function csvEscape(s: string): string {
    if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
}

function writePhotoReport(
    cohortYear: number,
    rows: NormalizedRow[],
    idByKey: Map<string, string> | null,
) {
    const withPhotos = rows.filter((r) => r.photo_filename);
    if (withPhotos.length === 0) {
        console.log('\nNo תמונה values in CSV — skipping photo report.');
        return;
    }
    const lines = ['student_id,first_name,last_name,phone,photo_filename'];
    for (const r of withPhotos) {
        const id = idByKey?.get(matchKey(r.first_name, r.last_name, r.phone)) ?? '';
        const cells = [id, r.first_name, r.last_name, r.phone, r.photo_filename!].map(
            csvEscape,
        );
        lines.push(cells.join(','));
    }
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const path = resolve(
        process.cwd(),
        `students-photo-report-${cohortYear}-${stamp}.csv`,
    );
    writeFileSync(path, lines.join('\n') + '\n', 'utf-8');
    console.log(`\nPhoto report written: ${path} (${withPhotos.length} rows)`);
}

// ---------------------------------------------------------------------------
// Main.
// ---------------------------------------------------------------------------
async function main() {
    const { values } = parseArgs({
        options: {
            file: { type: 'string' },
            'cohort-year': { type: 'string' },
            'dry-run': { type: 'boolean', default: false },
        },
    });

    if (!values.file) throw new Error('--file <path> is required');
    if (!values['cohort-year']) throw new Error('--cohort-year <year> is required');

    const filePath = resolve(values.file);
    const cohortYear = parseInt(values['cohort-year']!, 10);
    if (!Number.isFinite(cohortYear)) throw new Error('--cohort-year must be an integer');
    const dryRun = values['dry-run'] === true;

    console.log(`\n== Student import ==`);
    console.log(`File:        ${filePath}`);
    console.log(`Cohort year: ${cohortYear}`);
    console.log(`Mode:        ${dryRun ? 'DRY RUN (no writes)' : 'LIVE'}`);

    // ---- Parse CSV ----
    // We parse with header:false so we can detect duplicate headers explicitly
    // (papaparse's header:true silently renames duplicates, which would hide bugs
    // like the same Hebrew column pasted twice into the spreadsheet).
    // skipEmptyLines:'greedy' drops rows where every cell is empty/whitespace —
    // spreadsheet exports frequently include hundreds of trailing blank rows.
    const rawText = readFileSync(filePath, 'utf-8');
    const parsed = Papa.parse<string[]>(rawText, {
        header: false,
        skipEmptyLines: 'greedy',
    });

    if (parsed.errors.length > 0) {
        console.error('\nCSV parse errors:');
        parsed.errors.forEach((e) => console.error(`  ${e.message} (row ${e.row})`));
        process.exit(1);
    }

    const rows = parsed.data;
    if (rows.length === 0) {
        console.error('\nCSV is empty.');
        process.exit(1);
    }

    const headers = (rows[0] ?? []).map((h) => (h ?? '').trim());
    const dataRows = rows.slice(1);

    // Detect duplicate column headers (excluding fully blank header cells,
    // which are just trailing padding columns and are ignored).
    const headerSeen = new Set<string>();
    const headerDupes = new Set<string>();
    for (const h of headers) {
        if (h === '') continue;
        if (headerSeen.has(h)) headerDupes.add(h);
        headerSeen.add(h);
    }
    if (headerDupes.size > 0) {
        console.error(
            `\nDuplicate column headers detected: ${[...headerDupes].join(', ')}`,
        );
        console.error(
            `\nAll headers (index: value):\n  ${headers
                .map((h, i) => `${i}: ${h === '' ? '<empty>' : h}`)
                .join('\n  ')}`,
        );
        console.error(
            `\nFix the CSV so each required column appears exactly once, then re-run.`,
        );
        process.exit(1);
    }

    const missing = REQUIRED_HEADERS.filter((h) => !headers.includes(h));
    if (missing.length > 0) {
        console.error(`\nMissing required columns:\n  ${missing.join('\n  ')}`);
        console.error(`\nFound columns:\n  ${headers.join('\n  ')}`);
        process.exit(1);
    }

    console.log(`\nParsed ${dataRows.length} data rows (after skipping blanks).`);

    // ---- Row-level normalization ----
    // Build a header->index lookup so we don't depend on column order.
    const headerIndex = new Map<string, number>();
    headers.forEach((h, i) => {
        if (h !== '' && !headerIndex.has(h)) headerIndex.set(h, i);
    });
    const cellOf = (row: string[], header: string): string => {
        const idx = headerIndex.get(header);
        return idx == null ? '' : (row[idx] ?? '');
    };

    const normalized: NormalizedRow[] = [];
    const rowErrors: Array<{ rowNum: number; errors: string[]; hint: string }> = [];
    dataRows.forEach((row, i) => {
        // rowNum here is the row's position in the *cleaned* stream (1-indexed data
        // rows). It may not match the physical CSV line if greedy skipping removed
        // rows earlier, so we also print a hint (last name / first name / phone)
        // to help locate it in the source.
        const rowNum = i + 1;
        const rawRecord: Record<string, string> = {};
        for (const h of REQUIRED_HEADERS) rawRecord[h] = cellOf(row, h);

        const result = normalizeRow(rawRecord, rowNum);
        const hint = [
            cellOf(row, COL.lastName).trim(),
            cellOf(row, COL.firstName).trim(),
            cellOf(row, COL.phone).trim(),
        ]
            .filter(Boolean)
            .join(' / ') || '(row appears blank)';

        if (result.ok) normalized.push(result.row);
        else rowErrors.push({ rowNum, errors: result.errors, hint });
    });

    if (rowErrors.length > 0) {
        const MAX_SHOWN = 25;
        console.error(
            `\n${rowErrors.length} rows have errors — aborting before any writes:\n`,
        );
        rowErrors.slice(0, MAX_SHOWN).forEach(({ rowNum, errors, hint }) => {
            console.error(`  data row ${rowNum} [${hint}]: ${errors.join('; ')}`);
        });
        if (rowErrors.length > MAX_SHOWN) {
            console.error(`  ... and ${rowErrors.length - MAX_SHOWN} more`);
        }
        process.exit(1);
    }

    // ---- Duplicate detection within the CSV itself ----
    const firstSeen = new Map<string, number>();
    const dupErrors: string[] = [];
    normalized.forEach((r) => {
        const k = matchKey(r.first_name, r.last_name, r.phone);
        if (firstSeen.has(k)) {
            dupErrors.push(
                `rows ${firstSeen.get(k)} & ${r.rowNum}: duplicate (first, last, phone) triplet — ${r.last_name} ${r.first_name} ${r.phone}`,
            );
        } else {
            firstSeen.set(k, r.rowNum);
        }
    });
    if (dupErrors.length > 0) {
        console.error(`\nDuplicate identity triplets within CSV:`);
        dupErrors.forEach((e) => console.error(`  ${e}`));
        process.exit(1);
    }

    // ---- Connect to Supabase ----
    const supabase = createAdminClient();

    const { data: cohort, error: cohortErr } = await supabase
        .from('cohorts')
        .select('year')
        .eq('year', cohortYear)
        .maybeSingle();
    if (cohortErr) throw cohortErr;
    if (!cohort) {
        console.error(
            `\nCohort ${cohortYear} does not exist in the cohorts table. Create it first.`,
        );
        process.exit(1);
    }

    // ---- Load existing students for this cohort ----
    const { data: existing, error: exErr } = await supabase
        .from('students')
        .select('*')
        .eq('cohort_year', cohortYear)
        .is('deleted_at', null);
    if (exErr) throw exErr;

    const existingRows = existing ?? [];
    const existingByKey = new Map<string, (typeof existingRows)[number]>();
    const noPhoneRows: typeof existingRows = [];
    for (const s of existingRows) {
        if (s.phone) existingByKey.set(matchKey(s.first_name, s.last_name, s.phone), s);
        else noPhoneRows.push(s);
    }

    // ---- Build plan ----
    const inserts: NormalizedRow[] = [];
    const updates: Array<{
        id: string;
        diff: Record<string, [unknown, unknown]>;
        row: NormalizedRow;
    }> = [];
    const unchanged: NormalizedRow[] = [];
    const seenKeysNow = new Set<string>();

    for (const row of normalized) {
        const key = matchKey(row.first_name, row.last_name, row.phone);
        seenKeysNow.add(key);
        const ex = existingByKey.get(key);
        if (!ex) {
            inserts.push(row);
            continue;
        }
        const diff = computeDiff(ex as Record<string, unknown>, row);
        if (Object.keys(diff).length === 0) unchanged.push(row);
        else updates.push({ id: ex.id, diff, row });
    }

    const toDeactivate = existingRows.filter((s) => {
        if (!s.phone) return false; // can't match without phone, leave alone
        const key = matchKey(s.first_name, s.last_name, s.phone);
        return !seenKeysNow.has(key) && s.is_active;
    });

    // ---- Report ----
    console.log(`\n== Plan ==`);
    console.log(`  Insert:     ${inserts.length}`);
    console.log(`  Update:     ${updates.length}`);
    console.log(`  Unchanged:  ${unchanged.length}`);
    console.log(`  Deactivate: ${toDeactivate.length}`);
    if (noPhoneRows.length > 0) {
        console.log(
            `  (Existing rows with no phone, skipped from matching: ${noPhoneRows.length})`,
        );
    }

    if (inserts.length > 0) {
        console.log(`\n  Inserts:`);
        inserts.forEach((r) =>
            console.log(`    + ${r.last_name} ${r.first_name} (${r.phone})`),
        );
    }
    if (updates.length > 0) {
        console.log(`\n  Updates:`);
        updates.forEach((u) => {
            const fields = Object.keys(u.diff).join(', ');
            console.log(
                `    ~ ${u.row.last_name} ${u.row.first_name} (${u.row.phone}): ${fields}`,
            );
        });
    }
    if (toDeactivate.length > 0) {
        console.log(`\n  Deactivations:`);
        toDeactivate.forEach((s) =>
            console.log(`    - ${s.last_name} ${s.first_name} (${s.phone})`),
        );
    }

    if (dryRun) {
        console.log(`\n(Dry run — no changes made.)`);
        writePhotoReport(cohortYear, normalized, null);
        return;
    }

    // ---- Apply ----
    console.log(`\n== Applying ==`);

    const idByKey = new Map<string, string>();
    existingRows.forEach((s) => {
        if (s.phone) idByKey.set(matchKey(s.first_name, s.last_name, s.phone), s.id);
    });

    if (inserts.length > 0) {
        const payload = inserts.map((r) => rowToDbInsert(r, cohortYear));
        const { data: inserted, error } = await supabase
            .from('students')
            .insert(payload)
            .select('id, first_name, last_name, phone');
        if (error) throw error;
        (inserted ?? []).forEach((s) => {
            if (s.phone) idByKey.set(matchKey(s.first_name, s.last_name, s.phone), s.id);
        });
        console.log(`  Inserted: ${inserted?.length ?? 0}`);
    }

    for (const u of updates) {
        const { error } = await supabase
            .from('students')
            .update(rowToDbUpdate(u.row))
            .eq('id', u.id);
        if (error) throw error;
    }
    if (updates.length > 0) console.log(`  Updated: ${updates.length}`);

    if (toDeactivate.length > 0) {
        const ids = toDeactivate.map((s) => s.id);
        const { error } = await supabase
            .from('students')
            .update({ is_active: false })
            .in('id', ids);
        if (error) throw error;
        console.log(`  Deactivated: ${ids.length}`);
    }

    console.log(`\nDone.`);
    writePhotoReport(cohortYear, normalized, idByKey);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});