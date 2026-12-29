/**
 * Annual camp schedule import.
 *
 * Usage:
 *   pnpm tsx scripts/import-camps.ts --file <path.csv> --cohort-year 2026 [--dry-run]
 *
 * Semantics (per DECISIONS.md §8.3 + §7):
 *   - Match key: (cohort_year, camp_code) — see camp_code migration.
 *   - New codes in CSV                 → INSERT.
 *   - Matching active rows             → UPDATE if any field differs.
 *   - Matching soft-deleted rows       → REACTIVATE (clear deleted_at + update).
 *   - Active rows absent from CSV      → soft-delete (deleted_at = now()).
 *   - Soft-deleted rows absent from CSV → no-op.
 *   - Existing rows with NULL camp_code → skipped from matching (can't reconcile).
 *
 * Type-dependent field rules (mirror DB CHECKs):
 *   type = split      → subject required, cluster forbidden
 *   type = study_day  → cluster required, subject forbidden
 *   type = regular    → both forbidden
 *   type = closing    → both forbidden
 *
 * Dates in CSV: DD.M.YYYY, same as the students importer.
 * Cluster values: A/B (case-insensitive), stored as a/b in DB.
 *
 * The script uses the service-role admin client — bypasses RLS, no auth.uid().
 * created_by/updated_by are left NULL for camps (§7 makes them nullable for
 * exactly this reason). If aliases misbehave under tsx, replace the
 * '../src/lib/...' import with an absolute path.
 */

import './load-env';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import Papa from 'papaparse';
import { createAdminClient } from '../src/lib/supabase/admin';

// ---------------------------------------------------------------------------
// CSV column headers (exact, trimmed).
// ---------------------------------------------------------------------------
const COL = {
    code: 'קוד מחנה',
    name: 'שם המחנה',
    type: 'סוג',
    subject: 'מקצוע',
    cluster: 'קלאסטר',
    startDate: 'תאריך התחלה',
    endDate: 'תאריך סיום',
    location: 'מיקום',
} as const;

const REQUIRED_HEADERS = Object.values(COL);

// ---------------------------------------------------------------------------
// Enum mappings.
// ---------------------------------------------------------------------------
type CampType = 'study_day' | 'regular' | 'split' | 'closing';
type Cluster = 'a' | 'b';
type Subject = 'chemistry' | 'math' | 'physics' | 'cs';

const CAMP_TYPE: Record<string, CampType> = {
    'יום עיון': 'study_day',
    רגיל: 'regular',
    ספליט: 'split',
    סיום: 'closing',
};

const CAMP_TYPE_HE: Record<CampType, string> = {
    study_day: 'יום עיון',
    regular: 'רגיל',
    split: 'ספליט',
    closing: 'סיום',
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
function parseDate(input: string): string | null {
    const t = input.trim();
    if (!t) return null;
    const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
    if (!m) return null;
    const [, d, mo, y] = m;
    return `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

function parseCluster(input: string): Cluster | null {
    const t = input.trim().toLowerCase();
    if (t === 'a') return 'a';
    if (t === 'b') return 'b';
    return null;
}

function opt(s: string | undefined): string | null {
    if (s == null) return null;
    const t = s.trim();
    return t === '' ? null : t;
}

// ---------------------------------------------------------------------------
// Normalized row type.
// ---------------------------------------------------------------------------
type NormalizedRow = {
    rowNum: number;
    camp_code: string;
    name: string;
    camp_type: CampType;
    subject: Subject | null;
    cluster: Cluster | null;
    start_date: string;
    end_date: string;
    location: string | null;
};

function normalizeRow(
    raw: Record<string, string>,
    rowNum: number,
): { ok: true; row: NormalizedRow } | { ok: false; errors: string[] } {
    const errors: string[] = [];

    const camp_code = (raw[COL.code] ?? '').trim();
    const name = (raw[COL.name] ?? '').trim();
    const typeRaw = (raw[COL.type] ?? '').trim();
    const subjectRaw = (raw[COL.subject] ?? '').trim();
    const clusterRaw = (raw[COL.cluster] ?? '').trim();
    const startRaw = (raw[COL.startDate] ?? '').trim();
    const endRaw = (raw[COL.endDate] ?? '').trim();

    if (!camp_code) errors.push('קוד מחנה חסר — חובה לצורך זיהוי');
    if (!name) errors.push('שם המחנה חסר');

    const camp_type = CAMP_TYPE[typeRaw];
    if (!camp_type) errors.push(`סוג מחנה לא מזוהה: "${typeRaw}"`);

    const subject = subjectRaw ? SUBJECT[subjectRaw] ?? null : null;
    if (subjectRaw && !subject) errors.push(`מקצוע לא מזוהה: "${subjectRaw}"`);

    const cluster = clusterRaw ? parseCluster(clusterRaw) : null;
    if (clusterRaw && !cluster) {
        errors.push(`קלאסטר לא תקין: "${clusterRaw}" (נדרש A או B)`);
    }

    const start_date = parseDate(startRaw);
    if (!start_date) {
        errors.push(`תאריך התחלה בפורמט לא תקין: "${startRaw}" (נדרש DD.M.YYYY)`);
    }
    const end_date = parseDate(endRaw);
    if (!end_date) {
        errors.push(`תאריך סיום בפורמט לא תקין: "${endRaw}" (נדרש DD.M.YYYY)`);
    }
    if (start_date && end_date && end_date < start_date) {
        errors.push('תאריך הסיום חייב להיות אחרי או שווה לתאריך ההתחלה');
    }

    // Type-dependent field rules (mirror DB CHECKs).
    if (camp_type) {
        const typeHe = CAMP_TYPE_HE[camp_type];
        if (camp_type === 'split') {
            if (!subject) errors.push('מקצוע חובה עבור ספליט');
            if (cluster) errors.push('קלאסטר אסור עבור ספליט');
        } else if (camp_type === 'study_day') {
            if (!cluster) errors.push('קלאסטר חובה עבור יום עיון');
            if (subject) errors.push('מקצוע אסור עבור יום עיון');
        } else {
            // regular or closing
            if (subject) errors.push(`מקצוע אסור עבור ${typeHe}`);
            if (cluster) errors.push(`קלאסטר אסור עבור ${typeHe}`);
        }
    }

    if (errors.length > 0) return { ok: false, errors };

    return {
        ok: true,
        row: {
            rowNum,
            camp_code,
            name,
            camp_type: camp_type!,
            subject,
            cluster,
            start_date: start_date!,
            end_date: end_date!,
            location: opt(raw[COL.location]),
        },
    };
}

// ---------------------------------------------------------------------------
// DB payload builders + diff.
// ---------------------------------------------------------------------------
function rowToDbInsert(r: NormalizedRow, cohortYear: number) {
    return {
        camp_code: r.camp_code,
        name: r.name,
        camp_type: r.camp_type,
        subject: r.subject,
        cluster: r.cluster,
        start_date: r.start_date,
        end_date: r.end_date,
        location: r.location,
        cohort_year: cohortYear,
    };
}

function rowToDbUpdate(r: NormalizedRow, reactivate: boolean) {
    const payload = rowToDbInsert(r, /* unused */ 0) as Record<string, unknown>;
    delete payload.cohort_year;
    if (reactivate) payload.deleted_at = null;
    return payload;
}

const COMPARE_FIELDS = [
    'name',
    'camp_type',
    'subject',
    'cluster',
    'start_date',
    'end_date',
    'location',
] as const;

function computeDiff(
    existing: Record<string, unknown>,
    row: NormalizedRow,
): Record<string, [unknown, unknown]> {
    const diff: Record<string, [unknown, unknown]> = {};
    for (const f of COMPARE_FIELDS) {
        const a = existing[f] ?? null;
        const b = (row as unknown as Record<string, unknown>)[f] ?? null;
        if (a !== b) diff[f] = [a, b];
    }
    return diff;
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

    console.log(`\n== Camps import ==`);
    console.log(`File:        ${filePath}`);
    console.log(`Cohort year: ${cohortYear}`);
    console.log(`Mode:        ${dryRun ? 'DRY RUN (no writes)' : 'LIVE'}`);

    // ---- Parse CSV ----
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

    // Duplicate header detection (papaparse silently renames dupes with header:true).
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
        const rowNum = i + 1;
        const rawRecord: Record<string, string> = {};
        for (const h of REQUIRED_HEADERS) rawRecord[h] = cellOf(row, h);

        const result = normalizeRow(rawRecord, rowNum);
        const hint =
            [cellOf(row, COL.code).trim(), cellOf(row, COL.name).trim()]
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

    // ---- Duplicate camp_code within CSV ----
    const codeFirstSeen = new Map<string, number>();
    const dupErrors: string[] = [];
    normalized.forEach((r) => {
        if (codeFirstSeen.has(r.camp_code)) {
            dupErrors.push(
                `rows ${codeFirstSeen.get(r.camp_code)} & ${r.rowNum}: duplicate camp_code "${r.camp_code}"`,
            );
        } else {
            codeFirstSeen.set(r.camp_code, r.rowNum);
        }
    });
    if (dupErrors.length > 0) {
        console.error(`\nDuplicate camp_code values within CSV:`);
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

    // ---- Load existing camps (including soft-deleted, for reactivation) ----
    const { data: existing, error: exErr } = await supabase
        .from('camps')
        .select('*')
        .eq('cohort_year', cohortYear);
    if (exErr) throw exErr;

    const existingRows = existing ?? [];
    const existingByCode = new Map<string, (typeof existingRows)[number]>();
    const codelessRows: typeof existingRows = [];
    for (const c of existingRows) {
        if (c.camp_code) existingByCode.set(c.camp_code, c);
        else codelessRows.push(c);
    }

    // ---- Build plan ----
    const inserts: NormalizedRow[] = [];
    const updates: Array<{
        id: string;
        diff: Record<string, [unknown, unknown]>;
        row: NormalizedRow;
        reactivate: boolean;
    }> = [];
    const unchanged: NormalizedRow[] = [];
    const seenCodesNow = new Set<string>();

    for (const row of normalized) {
        seenCodesNow.add(row.camp_code);
        const ex = existingByCode.get(row.camp_code);
        if (!ex) {
            inserts.push(row);
            continue;
        }
        const diff = computeDiff(ex as Record<string, unknown>, row);
        const wasDeleted = ex.deleted_at != null;
        if (Object.keys(diff).length === 0 && !wasDeleted) {
            unchanged.push(row);
        } else {
            updates.push({ id: ex.id, diff, row, reactivate: wasDeleted });
        }
    }

    const toDeactivate = existingRows.filter((c) => {
        if (!c.camp_code) return false;
        if (c.deleted_at != null) return false;
        return !seenCodesNow.has(c.camp_code);
    });

    const reactivations = updates.filter((u) => u.reactivate);
    const pureUpdates = updates.filter((u) => !u.reactivate);

    // ---- Report ----
    console.log(`\n== Plan ==`);
    console.log(`  Insert:      ${inserts.length}`);
    console.log(`  Update:      ${pureUpdates.length}`);
    console.log(`  Reactivate:  ${reactivations.length}`);
    console.log(`  Unchanged:   ${unchanged.length}`);
    console.log(`  Deactivate:  ${toDeactivate.length}`);
    if (codelessRows.length > 0) {
        console.log(
            `  (Existing rows without camp_code, skipped from matching: ${codelessRows.length})`,
        );
    }

    if (inserts.length > 0) {
        console.log(`\n  Inserts:`);
        inserts.forEach((r) =>
            console.log(`    + [${r.camp_code}] ${r.name} (${r.start_date} → ${r.end_date})`),
        );
    }
    if (pureUpdates.length > 0) {
        console.log(`\n  Updates:`);
        pureUpdates.forEach((u) => {
            const fields = Object.keys(u.diff).join(', ');
            console.log(`    ~ [${u.row.camp_code}] ${u.row.name}: ${fields}`);
        });
    }
    if (reactivations.length > 0) {
        console.log(`\n  Reactivations:`);
        reactivations.forEach((u) => {
            const fields = Object.keys(u.diff);
            const extras = fields.length > 0 ? ` + ${fields.join(', ')}` : '';
            console.log(`    ↑ [${u.row.camp_code}] ${u.row.name}${extras}`);
        });
    }
    if (toDeactivate.length > 0) {
        console.log(`\n  Deactivations:`);
        toDeactivate.forEach((c) =>
            console.log(`    - [${c.camp_code}] ${c.name} (${c.start_date} → ${c.end_date})`),
        );
    }

    if (dryRun) {
        console.log(`\n(Dry run — no changes made.)`);
        return;
    }

    // ---- Apply ----
    console.log(`\n== Applying ==`);

    if (inserts.length > 0) {
        const payload = inserts.map((r) => rowToDbInsert(r, cohortYear));
        const { error } = await supabase.from('camps').insert(payload);
        if (error) throw error;
        console.log(`  Inserted: ${inserts.length}`);
    }

    for (const u of updates) {
        const { error } = await supabase
            .from('camps')
            .update(rowToDbUpdate(u.row, u.reactivate))
            .eq('id', u.id);
        if (error) throw error;
    }
    if (pureUpdates.length > 0) console.log(`  Updated: ${pureUpdates.length}`);
    if (reactivations.length > 0)
        console.log(`  Reactivated: ${reactivations.length}`);

    if (toDeactivate.length > 0) {
        const ids = toDeactivate.map((c) => c.id);
        const nowIso = new Date().toISOString();
        const { error } = await supabase
            .from('camps')
            .update({ deleted_at: nowIso })
            .in('id', ids);
        if (error) throw error;
        console.log(`  Deactivated: ${ids.length}`);
    }

    console.log(`\nDone.`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});