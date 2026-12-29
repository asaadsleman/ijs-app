# Israeli Junior Science PWA — Decisions Log

Living document capturing locked-in architectural, product, and data-model decisions.
Update at the end of every working session. Anything not here is still open.

---

## 1. Project overview

Web/mobile PWA for the staff of the Israeli Junior Science program: 9th-grade
gifted students studying two of four subjects (Chemistry, Math, Physics, CS).

**Users:** 11–12 staff members (mix of admins and instructors).
**Students:** ~100 per cohort year.
**Camps:** ~10 per cohort year (Sept–June, Israeli school year).
**Cost target:** $0/month for v1.

**Core screens (v1):**
- Camp dates
- Student notes (post-camp, per student per subject)
- Tasks list (with attachments)
- Hours report (exportable for internal tracking)
- Homework submissions (grades logged in this system; files live in Moodle)

---

## 2. Stack

| Layer            | Choice                                                                 |
| ---------------- | ---------------------------------------------------------------------- |
| Framework        | Next.js 16 (App Router) + TypeScript                                   |
| Bundler          | Turbopack (default in Next 16)                                         |
| Hosting          | Vercel (Hobby tier)                                                    |
| Database + Auth  | Supabase (Postgres, magic-link auth, RLS)                              |
| File storage     | Google Drive via bootstrap Gmail (OAuth 2.0, `drive.file` scope)       |
| UI kit           | shadcn/ui — Radix UI variant, **Nova** preset (Lucide icons, Geist font) |
| Styling          | Tailwind CSS                                                           |
| Forms            | React Hook Form + Zod                                                  |
| Server state     | TanStack Query                                                         |
| PWA              | Serwist                                                                |
| Dates            | date-fns + date-fns-tz (`Asia/Jerusalem`)                              |
| File uploads UX  | react-dropzone                                                         |
| CSV I/O          | papaparse                                                              |
| XLSX I/O         | SheetJS (`xlsx`)                                                       |
| Image processing | sharp (server-side resize before Drive upload)                         |
| Drive SDK        | `googleapis` npm package (server-only)                                 |
| CLI env loading  | dotenv (dev dep; scripts only — Next.js loads its own env)             |
| Package manager  | pnpm                                                                   |
| Node runtime     | Node.js 20+                                                            |

---

## 3. Auth & keys (Next.js 16 + Supabase current key model)

**Supabase uses the new `publishable` / `secret` key scheme, not the legacy `anon` / `service_role` JWTs.**

Env vars in `.env.local` (and `.env.example` committed with blanks):

```
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
GOOGLE_DRIVE_OWNER_EMAIL=              # bootstrap Gmail (for reference/docs; not read at runtime)
GOOGLE_OAUTH_CLIENT_ID=
GOOGLE_OAUTH_CLIENT_SECRET=
GOOGLE_OAUTH_REFRESH_TOKEN=            # captured once via scripts/get-refresh-token.ts
GOOGLE_ROOT_FOLDER_ID=                 # /ijst/ root folder ID in the bootstrap Gmail's My Drive
TZ=Asia/Jerusalem
```

- `SUPABASE_SECRET_KEY` bypasses RLS. Server-only. Never in `NEXT_PUBLIC_*`.
- `GOOGLE_OAUTH_REFRESH_TOKEN` is a long-lived credential — treat it like a password. Server-only, never in `NEXT_PUBLIC_*`. If it ever leaks or is revoked, re-run scripts/get-refresh-token.ts to mint a new one.

**Supabase dashboard config:**
- Region: Central EU (Frankfurt).
- Data API: **enabled.**
- Auto-expose new tables: **disabled** (explicit grants per table).
- Automatic RLS on new tables: **enabled** (safety net).
- Auth: magic-link email only, email confirmation disabled.
- Site URL + Redirect URLs: `http://localhost:3000` for dev; add Vercel URL for prod.
- **Signup model: invite-only.** No self-signup flow. Admin invites new staff by adding them via Supabase auth; auth trigger provisions their `staff` row with `is_active = true` and no role. Admin then assigns role via `/admin/staff`.
- **Data API grants: explicit and inherited.** Because "Auto-expose new tables" is off, new tables receive zero grants to the API roles by default — including `service_role`. Migration `<timestamp>_grant_api_roles.sql` sets `ALTER DEFAULT PRIVILEGES` on `public` so future tables automatically get `ALL` for `service_role` and `SELECT/INSERT/UPDATE/DELETE` for `authenticated`. `anon` gets nothing (invite-only app). RLS still gates row visibility for `authenticated`; `service_role` bypasses RLS as usual. **Consequence:** new migrations don't need per-table `GRANT` statements, but any migration that creates a new schema, or that changes grants explicitly, needs to remember this.

**CLI script env loading:** Next.js auto-loads `.env.local` at build/dev time; standalone `tsx` scripts do not. Every CLI script imports `scripts/load-env.ts` as its first import so env vars are populated before any other module (e.g. the Supabase admin client) reads `process.env`. This has to be a *separate module* imported first, not an inline `dotenv.config()` call — ESM hoists all imports above top-level code, so inline dotenv runs too late.

**SMTP:** built-in Supabase email OK for dev testing. Switch to Resend (or Brevo if no domain) before onboarding staff.

---

## 4. Next.js 16 conventions worth remembering

- `cookies()`, `headers()`, `params`, `searchParams` are **async** — always `await`.
- `fetch` and Route Handlers are **uncached by default**. Opt into caching per-page with `export const revalidate = N`.
- The `middleware.ts` file convention is **deprecated → renamed to `proxy.ts`**.
  - Codemod: `npx @next/codemod@canary middleware-to-proxy .`
  - Function name: `export async function proxy(request)`, not `middleware`.
  - Location for src-dir projects: **`src/proxy.ts`** (not inside `src/app/`).
- Turbopack is default. Fall back to webpack (`next dev --webpack`) only if a specific package misbehaves.

---

## 5. File structure

```
ijs-app/
├── src/
│   ├── proxy.ts                                # session refresh + auth gating
│   ├── app/
│   │   ├── layout.tsx
│   │   ├── page.tsx                            # home (redirects to /login if unauthed)
│   │   ├── sign-out-button.tsx
│   │   ├── login/page.tsx
│   │   ├── auth/callback/route.ts
│   │   ├── students/
│   │   │   ├── page.tsx                        # roster (Hebrew/RTL, cohort + status filters, name search)
│   │   │   ├── students-table.tsx              # client component
│   │   │   └── [id]/page.tsx                   # read-only detail
│   │   ├── camps/
│   │   │   ├── page.tsx                        # list grouped by month (Asia/Jerusalem)
│   │   │   ├── camps-filters.tsx               # client component (cohort + upcoming/past/all)
│   │   │   └── [id]/page.tsx                   # read-only detail
│   │   └── api/
│   │       ├── upload/route.ts                 # Phase 5B remainder (built with tasks; also fills Phase 3 remainder)
│   │       └── photos/[type]/[id]/route.ts     # deferred to photo UI (v1.1)
│   ├── components/ui/                          # shadcn components
│   └── lib/
│       ├── supabase/
│       │   ├── client.ts                       # browser (RCC)
│       │   ├── server.ts                       # RSC / Server Actions / Route Handlers
│       │   ├── admin.ts                        # bypasses RLS (scripts, server-only)
│       │   └── middleware.ts                   # updateSession() helper
│       ├── drive/
│       │   ├── client.ts
│       │   ├── log.ts
│       │   ├── operations.ts
│       │   ├── folders.ts
│       │   └── index.ts
│       ├── students/
│       │   ├── labels.ts                       # Subject / Gender Hebrew maps (forward)
│       │   └── queries.ts                      # + listCohortYears / getCurrentCohortYear (colocated for now — see §11)
│       └── camps/
│           ├── labels.ts                       # CampType / Cluster Hebrew maps
│           └── queries.ts
├── scripts/
│   ├── get-refresh-token.ts                    # one-time OAuth consent flow
│   ├── bootstrap-drive-root.ts                 # creates /ijst/ root in bootstrap Gmail's Drive
│   ├── load-env.ts                             # loads .env.local for CLI (ESM-safe; imported first by every script)
│   ├── import-students.ts                      # reconciling per-cohort import
│   └── import-camps.ts                         # reconciling per-cohort import
├── supabase/
│   └── migrations/
│       ├── <timestamp>_initial_schema.sql              # Phase 1 schema (locked)
│       ├── <timestamp>_grant_api_roles.sql             # Explicit API-role grants + default privs
│       ├── <timestamp>_drive_sync_log_entity_id_to_text.sql  # see §8.9
│       └── <timestamp>_add_camps_camp_code.sql         # stable identity for camps importer (§8.3)
└── DECISIONS.md
```

---

## 6. Google Drive integration model

Bootstrap Gmail owns all files in its own My Drive (15GB free). The server authenticates to Drive via OAuth 2.0: a one-time consent flow captures a refresh token, which the server exchanges for short-lived access tokens on every Drive call.

Why not a service account: as of April 15, 2025, newly created service accounts cannot own Drive items and no longer receive the 15GB storage grant — service accounts now effectively require a paid Google Workspace Shared Drive. OAuth against a personal Gmail preserves the original architecture (files owned by a single controlled account, 15GB free, per-folder sharing via the Drive permissions API) with no ongoing cost.

Access model:

All uploads/downloads happen server-side, authenticated as the bootstrap Gmail via OAuth.
Staff get direct Drive access via programmatic per-folder sharing (per-subject folder for instructors + General; admins get access to everything).
Photo folders are admin-only for Drive access — instructors view photos only through the app.
staff.google_email stores the Gmail to share with (falls back to login_email).
Reconciliation: when staff/subjects change, an admin action re-syncs Drive permissions to match the DB.

OAuth consent screen must be set to "In Production" (unverified is fine) — Testing-mode refresh tokens expire after 7 days. Since we authorize exactly one account (the bootstrap Gmail), we sit under the 100-user personal-use exemption and don't need Google's formal verification. The bootstrap Gmail clicks through one "unverified app" warning during the initial consent flow.

OAuth scope: drive.file (non-sensitive). The app can only see and modify files it creates itself; this is fine because every folder and file in /ijst/ is created by the server. Consequence: the /ijst/ root folder must be created programmatically (via scripts/bootstrap-drive-root.ts), not manually in the Drive web UI, or the app cannot see it.

Why not the broader drive scope: as of 2025–2026, Google Cloud Console blocks publishing the restricted drive scope to Production without a formal 3–5 day verification review, even for personal-use apps under the 100-user exemption. drive.file is non-sensitive and publishable without review. Since §6's model routes all writes through /api/upload, the app never needs to see files it didn't create.

**Folder layout in Drive (cohort-scoped at top level):**
```
/ijst/                                  ← root (GOOGLE_ROOT_FOLDER_ID)
  /2026/                                ← cohort year (Sept 2026 – Jun 2027)
    /photos/
      /students/                        ← admin-only Drive access
      /staff/                           ← admin-only Drive access
    /camps/
      /2026-09 September Camp/
        /chemistry/                     ← shared with chem instructors + admins
        /math/                          ← shared with math instructors + admins
        /physics/                       ← shared with physics instructors + admins
        /cs/                            ← shared with CS instructors + admins
    /general/                           ← shared with all staff for this cohort
  /2027/
    ...
```

- Staff photos are **also cohort-scoped** — turnover (especially of junior staff) is high enough that yearly folders serve as the historical staff record. Old-year folders become the archive.
- Subfolders created lazily; IDs cached in `cohorts.*_folder_id`, `camps.drive_folder_id`, `camp_subject_folders.drive_folder_id`, `tasks.drive_folder_id`.

**Task folder placement (v1 default, set in `ensureTaskFolder`):**
- Task with `camp_id` + `subject` → placed inside that camp's per-subject folder
- Task with `camp_id` only → placed directly inside the camp folder
- Task with neither → placed in the current cohort's `general/` folder
- Folder name: `Task - {sanitized title}`. Name collisions are harmless; the Drive folder ID is the identity, not the name.

**All uploads flow through one route:** `POST /api/upload`.

**All Drive API calls logged to `drive_sync_log` table** (op, entity, status, error).

**Race-safe lazy creation:** every ensurer follows the pattern *check DB cache → create in Drive → conditionally persist ID via `UPDATE ... WHERE col IS NULL` or unique-constraint insert → if the race is lost, trash the orphan Drive folder and return the winner's ID*. No advisory locks needed at this scale.

**Photo serving:** photos are proxied via `GET /api/photos/[type]/[id]` — server checks RLS, fetches from Drive via the OAuth client, returns image with `Cache-Control: private, max-age=3600`. Cache busting via `?v=<updated_at>` query param when a photo is replaced.

**Future migration path:** if the program adopts Google Workspace, migrate to a Shared Drive with a one-time script that re-parents existing folders under the Shared Drive root; `drive_file_id` values stay valid (Drive file IDs don't change on move).

---

## 7. Foundational data-model principles

- **Drive is the source of truth for files; the DB is an index.** Every user-uploaded file (attachments, photos, and future assets like lesson plans and handouts) lives in Drive. The DB stores only the `drive_file_id` pointer and query/display metadata (filename, mime type, size, uploaded_by, uploaded_at, associations). The DB never contains file bytes. If a file exists in Drive but not in the DB it's an orphan; if referenced in the DB but missing from Drive that's a sync bug logged in `drive_sync_log`.
- **Soft-delete on assets, tasks, events, notes, submissions, etc.** via `deleted_at timestamptz`. Queries filter `WHERE deleted_at IS NULL`.
- **Uniqueness constraints on soft-deletable rows use partial indexes** with `WHERE deleted_at IS NULL` — a soft-deleted row must not block a new row with the same key.
- **Staff use `is_active boolean`** (not `deleted_at`) — profiles can be deactivated but their historical notes/files remain intact.
- **Auditing:** `created_at` + `updated_at` (with trigger) on all tables. `created_by` / `updated_by` (FK to `staff.id`) on: `students`, `student_notes`, `tasks`, `homeworks`, `homework_submissions`, `camp_attendance_days`, `hours_entries`. Both columns are **nullable** so the CLI importer (service role, no `auth.uid()`) and the auth trigger can insert without them. **No dedicated audit_log table in v1** — revisit if needed.
- **Cohort model:** students are one-cohort-per-year. Preserve historical rows via `is_active = false` + `cohort_year int`. New year = new import; old students stay in DB, no longer show in current lists.
- **No mid-year student joins.** Students can only leave (deactivate) during a cohort year, never join. The annual import is the sole path for a student to enter the system.
- **Cohort year encoding:** `int`, using the **starting** calendar year. `2026` = the Sept 2026 – Jun 2027 school year. Documented via column comment. Display formatting (`"2026–2027"`) handled in the UI layer.
- **Timestamps:** always store UTC in Postgres, render in `Asia/Jerusalem`.
- **Derived data (homework pre-creation, subject-change backfill):** implemented as **server-side functions** called from server actions, not DB triggers. Trade-off accepted: only the app can insert homeworks / change subjects, so "impossible to forget" isn't needed. Wins: testability, straightforward RLS, simpler migrations.
- **Cross-table CHECK-style validations (e.g. `camp_attendance_days.attendance_date` within the parent camp's date range):** enforced at the **app layer via Zod**, not via triggers.
- **CSV seed files ship with UTF-8 BOM (`EF BB BF`).** Browser downloads to Windows filesystems retranscode BOM-less UTF-8 to Latin-1 en route to disk, silently corrupting Hebrew headers (`ק` → `×§`). Both importers strip BOMs on read (papaparse handles this automatically), so the BOM is a Windows-safety measure not a parser requirement. Verify any seed CSV with `file <name>.csv` → `UTF-8 (with BOM) text`. Don't preview seed CSVs in Excel without a BOM — Excel guesses Latin-1.
- **CSV importer semantics are reconciling per-cohort, all-or-nothing.** Any row-level validation failure, duplicate identity key within the CSV, or duplicate column header aborts the run before any writes. Row-level errors are reported with a hint (identity fields from the row) so the operator can locate the offender in the source file. Deactivation is soft (`is_active = false` for students; `deleted_at = now()` for camps). Every importer supports `--dry-run` which prints the full plan without writing.

---

## 8. Locked data-model decisions

**Schema is now implemented in `supabase/migrations/<timestamp>_initial_schema.sql`.**
Migrations shipped since: `_grant_api_roles.sql`, `_drive_sync_log_entity_id_to_text.sql`, `_add_camps_camp_code.sql`.
This section remains the human-readable spec; the SQL is the source of truth.

### 8.1 Staff

```
staff:
  id                  uuid pk (FK auth.users)
  login_email         text  (from Supabase auth)
  google_email        text nullable  (falls back to login_email for Drive sharing)
  full_name           text
  is_admin            boolean not null default false
  instructor_subject  enum('chemistry','math','physics','cs') nullable
  is_active           boolean not null default true
  drive_photo_id      text nullable  (photo lives in /ijst/{current_year}/photos/staff/)
  created_at, updated_at
```

- Admin and instructor are **independent flags**. Someone can be both. A pure-admin manager with no `instructor_subject` is fully supported.
- Instructors teach **exactly one subject** in v1.
- **No `seniority` field** — "lead" vs "instructor" is presentational only.
- No `deleted_at` on staff — deactivation via `is_active = false`.
- **No DB CHECK constraint** enforcing "active staff must have a role." Enforced at app layer (Zod on the admin staff form). Allows the auth trigger to insert a fresh row for a signup that hasn't been assigned a role yet.
- Auth trigger: on `auth.users` insert, create staff row with `is_admin=false, instructor_subject=null, is_active=true`. Since signup is invite-only, active-by-default is safe; admin assigns role via `/admin/staff`.
- **Staff photo UI slips to v1.1** — column exists in v1 so no migration needed later.

### 8.2 Students

```
students:
  id                uuid pk
  first_name        text not null
  last_name         text not null
  phone             text nullable
  email             text nullable  (student's own email, not parent's)
  gender            enum('male','female','other','prefer_not_to_say') nullable
  birth_date        date nullable
  city              text nullable
  school            text nullable
  health_notes      text nullable
  other_programs   text nullable  (freeform)
  important_info    text nullable  (freeform, "important info to know/remember"; UI label: "הערות כלליות")
  drive_photo_id    text nullable  (photo lives in /ijst/{cohort_year}/photos/students/)
  subject_a         enum
  subject_b         enum
  cohort_year       int
  is_active         boolean not null default true
  deleted_at        timestamptz nullable
  created_at, updated_at, created_by, updated_by
  CHECK (subject_a <> subject_b)
```

- **Name is split into `first_name` + `last_name`**, both `NOT NULL`. Enables roster sorting by last name and matches the CSV importer's expected columns.
- **No student sign-up flow.** Imported by admin from spreadsheet (CLI script in v1, admin UI in v2).
- **No mid-year joins** — see foundational principle in §7.
- Subject A vs B are **truly equal** — no "primary/secondary." Special cases go in `important_info`.
- Subject pair can theoretically change during year (rare); triggers backfill of open homework submissions (see §8.6).
- **Importer match key (reconciling):** normalized `(first_name, last_name, phone)` triplet within `cohort_year`. Phone normalization: strip non-digits; if result is 9 digits starting with `5`, prepend `0`. Rows in DB not in CSV → `is_active = false`. Missing phone in CSV → hard reject (identity ambiguous).
- **Photo report:** the importer emits `students-photo-report-<year>-<stamp>.csv` mapping student_id → photo filename from the `תמונה` column, for future photo reconciliation (v1.1).

### 8.3 Camps

```
camps:
  id                uuid pk
  camp_code         text nullable     (stable per-cohort identity for the bulk importer; see below)
  name              text
  camp_type         enum('study_day','regular','split','closing')
  subject           enum nullable  (required iff type='split')
  cluster           enum('a','b') nullable  (required iff type='study_day'; = student's subject A or B)
  start_date        date
  end_date          date
  location          text nullable  (freeform, few recurring venues)
  cohort_year       int
  drive_folder_id   text nullable  (created lazily on first file upload)
  deleted_at        timestamptz nullable
  created_at, updated_at
  CHECK (end_date >= start_date)
  CHECK constraints on type-dependent fields:
    type='split'      → subject IS NOT NULL AND cluster IS NULL
    type='study_day'  → cluster IS NOT NULL AND subject IS NULL
    type IN ('regular','closing') → subject IS NULL AND cluster IS NULL
```

**Partial unique index for camp_code:**
```sql
CREATE UNIQUE INDEX camps_cohort_code_unique
  ON camps (cohort_year, camp_code)
  WHERE camp_code IS NOT NULL AND deleted_at IS NULL;
```

```
camp_subject_folders:
  id, camp_id, subject, drive_folder_id
  UNIQUE (camp_id, subject)
```
Per-subject subfolder within each camp folder in Drive. Created lazily.

- Camps are **date-based only**, no times. Session-level times will live on `camp_sessions` (attendance work, deferred).
- **`camp_code` provides stable identity for the reconciling bulk importer.** Human-readable (e.g. `2026-09-A`, `2027-01-chem`, `2027-06-closing`). Treat as immutable — the display `name` can change freely, but the code is the match key for upserts. Changing a code creates a new conceptual camp and orphans dependent data. The partial index excludes soft-deleted rows, so a re-import with a previously-deactivated code triggers **reactivation** (clear `deleted_at`, apply new fields) rather than blocking on the unique constraint.
- **Importer match key (reconciling):** `(cohort_year, camp_code)`. Five-bucket plan: Insert / Update / Reactivate / Unchanged / Deactivate. Deactivation = `deleted_at = now()`. Codeless existing rows are skipped from matching.
- **No manual camp create/edit UI in v1.** The CSV re-import is the only correction path. Reconsider once admins request it.

### 8.4 Notes

```
student_notes:
  id           uuid pk
  student_id   FK
  camp_id      FK
  subject      enum  (which of the student's two subjects this note is about)
  author_id    FK staff
  body         text
  deleted_at, created_at, updated_at, created_by, updated_by
```

**Partial unique index:**
```sql
CREATE UNIQUE INDEX student_notes_unique_active
  ON student_notes (student_id, camp_id, subject)
  WHERE deleted_at IS NULL;
```

- Text only. **No attachments.**
- Scoped to camp context only. General student observations go in `students.important_info`.
- Up to 2 notes per student per camp (one per subject) — only materializes on `regular`/`closing` camps, and only admins see both slots.

**Note-slot model.** A "slot" is a `(student, subject)` pair eligible for a note at a given camp. The camp type decides which slots exist; a slot is either empty or filled with one active note.

| Camp type | Slots per active student in cohort |
| --- | --- |
| `split` | one, subject = `camp.subject` — only for students whose `subject_a` or `subject_b` matches |
| `study_day`, cluster A | one, subject = `student.subject_a` |
| `study_day`, cluster B | one, subject = `student.subject_b` |
| `regular` / `closing` | two: `(s, s.subject_a)` and `(s, s.subject_b)` |

Instructor view = slots filtered to `slot.subject = instructor_subject()`. Admin view = all slots. RLS on `students` already hides students whose subjects don't match the instructor, so for most camp types the slot filter is cosmetic; for `study_day` where the cluster subject doesn't match the viewer's teaching subject, the filter drops rows that RLS lets through.

**Edit / soft-delete permission:** `author_id` or admin only. Enforced in `upsertNote` / `softDeleteNote` server actions (not via RLS, to avoid tightening the existing instructor UPDATE policy). RLS still gates visibility.

**Authoring surfaces:**
- `/camps/[id]` — primary. Mobile-first list split into "still to write" (collapsed) and "written" (collapsed), inline textarea editor on tap.
- `/students/[id]` — read-only history, sorted by camp start_date desc.

**Create-or-edit:** lookup-then-write (not Postgres `ON CONFLICT`), because the authorization check needs the existing row's `author_id`. The race window (two staff writing the same slot in the same instant) is accepted; the partial unique index will reject the second insert and the user retries. In a 100-student / 11-staff program this is a non-issue.

### 8.5 Tasks

```
tasks:
  id               uuid pk
  title            text not null
  description      text not null default ''
  camp_id          FK nullable  (optional camp link)
  subject          enum nullable
  start_date       date not null default (now() at Asia/Jerusalem)::date
  notify_at        timestamptz nullable  (single reminder)
  due_at           date not null
  status           enum('open','done','cancelled') default 'open'
  completed_at     timestamptz nullable  (set when status → 'done')
  completed_by     FK staff nullable     (who closed it)
  drive_folder_id  text nullable  (created lazily on first attachment)
  created_by       FK staff not null
  deleted_at, created_at, updated_at, updated_by
  CHECK (completed_at + completed_by are both set iff status='done')
```

```
task_assignees:
  task_id  FK
  staff_id FK
  PRIMARY KEY (task_id, staff_id)
```

```
task_attachments:
  id, task_id, drive_file_id, drive_url, filename, mime_type, size_bytes,
  uploaded_by, uploaded_at
```

- Anyone can create tasks; default assignee = creator, changeable at creation.
- **Multiple assignees** allowed. Any assignee (or the creator, or an admin) can close the task — single status on `tasks`, no per-assignee tracking.
- Single reminder date per task.
- Due date **required**. Long-term tasks use far-future dates (semi-abuse but acceptable).
- Description is `NOT NULL DEFAULT ''` — required in DB, optional in UI (blank string is fine).

### 8.6 Homework

```
homeworks:
  id               uuid pk
  name             text
  subject          enum
  camp_id          FK nullable
  assigned_at      date
  due_at           date
  grading_scheme   text nullable  (freeform description of how this HW is graded)
  deleted_at, created_at, updated_at, created_by, updated_by
  CHECK (due_at >= assigned_at)
```

```
homework_submissions:
  id               uuid pk
  homework_id      FK
  student_id       FK
  submitted_at     timestamptz nullable  (NULL = not submitted)
  grade_display    text nullable         (freeform: "87", "A-", "8/10 great work", etc.)
  grading_notes    text nullable
  graded_by        FK staff nullable
  deleted_at, created_at, updated_at, created_by, updated_by
```

**Partial unique index:**
```sql
CREATE UNIQUE INDEX homework_submissions_unique_active
  ON homework_submissions (homework_id, student_id)
  WHERE deleted_at IS NULL;
```

- **Files live in Moodle**, not Drive or this system. No `drive_file_id`, `filename`, `mime_type`, `moodle_url` fields — instructors record grades in this system and reference Moodle separately for the actual submission.
- **Pre-creation is a server-side function** called from the homework-create server action. On homework insert, insert one submission row per currently-eligible active student (subject_a = hw.subject OR subject_b = hw.subject, is_active = true, current cohort). `submitted_at IS NULL` = not submitted. Both inserts run in the same transaction.
- **No backfill for new students** — mid-year joins don't exist (§7).
- **Deactivated students**: existing rows left untouched. If they submitted before deactivation, the record stays; if not, the row remains as "not submitted" (accurate history).
- **Subject change** (admin-only): server-side function called from the subject-change server action auto-creates rows for the new subject's open homeworks (`assigned_at <= now AND due_at >= now`). Past-due homeworks are **not** backfilled. Rows for the old subject stay in place (historical truth).
- **Instructors log submissions** on students' behalf. Students do not access this system.

### 8.7 Hours & camp attendance

Hours module is a **convenience view for staff and admins**, not a billing document. Accounting has their own system; batched numbers are typed into it manually by a dedicated employee outside this dashboard.

**Two tables:**

```
hours_entries:
  id              uuid pk
  staff_id        FK
  entry_date      date not null        -- when the work was done (user-set, can be past)
  duration_hours  numeric(5,2) not null -- e.g. 2.50 for 2h 30m
  description     text not null
  camp_id         FK nullable
  task_id         FK nullable
  homework_id     FK nullable
  deleted_at, created_at, updated_at, created_by, updated_by
  CHECK (at most one of camp_id / task_id / homework_id is set)
  CHECK (duration_hours > 0)
```

```
camp_attendance_days:
  id                uuid pk
  staff_id          FK
  camp_id           FK
  attendance_date   date not null
  notes             text nullable
  deleted_at, created_at, updated_at, created_by, updated_by
  -- attendance_date within camp date range: enforced at app layer (Zod), not DB
```

**Partial unique index on camp_attendance_days:**
```sql
CREATE UNIQUE INDEX camp_attendance_days_unique_active
  ON camp_attendance_days (staff_id, camp_id, attendance_date)
  WHERE deleted_at IS NULL;
```

- `hours_entries` is duration-based (date + hours). Dropped `started_at`/`ended_at` — users self-report retroactively, precise timestamps aren't needed.
- `camp_attendance_days` records **presence** — one row per staff-per-camp-per-day-attended. Partial camp attendance is common ("was there Tue/Wed but not Thu of a 3-day camp"). Partial camp days coexist with `hours_entries` on the same date (e.g. present at camp AM + logged 3 hours of prep PM).
- Instructor logs their own entries; **no approval workflow**.
- Linkage to camp / task / homework on `hours_entries` is **optional** (nullable FKs, not polymorphic).

**Export:**

```
hours_exports:
  id                  uuid pk
  staff_id            FK       -- whose activity was exported
  exported_by         FK staff -- self or admin
  title               text not null    -- user-provided, e.g. "January 2026"
  date_range_start    date
  date_range_end      date
  total_hours         numeric(7,2)     -- sum of duration_hours in range
  total_camp_days     int              -- count of attendance days in range
  exported_at         timestamptz default now()
  file_name           text
  notes               text nullable
  CHECK (date_range_end >= date_range_start)
```

- **XLSX** primary format (SheetJS). CSV as optional secondary if trivial.
- **Per-user only** — never a multi-user file. Instructors export their own; admins can export any single user's.
- Two sections in the XLSX: "Hours worked" + "Camp days present" + totals summary.
- UI flow: "Create hours report" → pick date range → give it a title → generate + log to `hours_exports`.
- Users see their own export history; admins see everyone's. Soft lock only (no edit-blocking on entries) — it's an activity log, not a billing snapshot.

### 8.8 Cohorts

```
cohorts:
  year                        int primary key      -- 2026 for Sept 2026 – Jun 2027
  is_current                  boolean not null default false
  drive_folder_id             text nullable        -- /ijst/2026/
  photos_folder_id            text nullable        -- /ijst/2026/photos/
  student_photos_folder_id    text nullable        -- /ijst/2026/photos/students/
  staff_photos_folder_id      text nullable        -- /ijst/2026/photos/staff/
  camps_folder_id             text nullable        -- /ijst/2026/camps/
  general_folder_id           text nullable        -- /ijst/2026/general/
  created_at, updated_at
```

**Partial unique index — exactly one current cohort:**
```sql
CREATE UNIQUE INDEX cohorts_only_one_current
  ON cohorts (is_current)
  WHERE is_current = true;
```

- `is_current` is explicit (not derived from date) — avoids Sept-vs-summer ambiguity during rollover.
- All folder IDs nullable, populated lazily on first use — same pattern as `camps.drive_folder_id`.
- `students.cohort_year` and `camps.cohort_year` remain plain `int` for now — can promote to FK later if useful.
- **Bootstrap**: initial migration seeds `(year: 2026, is_current: true)`.

### 8.9 Drive bookkeeping

```
drive_sync_log:
  id, operation, entity_type,
  entity_id text nullable,          -- text, not uuid: some entities key by
                                    -- int year (cohorts) or composite string
                                    -- ("<campId>:<subject>" for camp_subject_folders)
  drive_file_id, status, error_message, created_at

drive_permission_state:
  id, folder_id, google_email, permission_id (from Drive API), role, synced_at
  UNIQUE (folder_id, google_email)
```

Admin-only visibility. Used for debugging and reconciliation.

- Changed `entity_id` from `uuid` to `text` in migration `<timestamp>_drive_sync_log_entity_id_to_text.sql`. Original spec assumed all entities had UUID PKs; in practice, cohorts key on int year and `camp_subject_folders` ops key on a composite. UUIDs still round-trip as text so nothing else needed to change.
- `logDriveOp` swallows insert failures (prints to stderr) — logging must never break a caller's Drive operation.

### 8.10 Attendance (design pending)

Attendance is **per-class-session**, recorded by instructors, tied to specific sessions during camps. Design of `camp_sessions` and `attendance` tables pending — this is v1's most complex feature and needs careful modeling. Deferred to a dedicated session before the feature is needed (~1 month out).

---

## 9. RLS strategy

Two Postgres helper functions read from `auth.uid()`:

- `is_admin() → boolean` — `SECURITY DEFINER`, fixed `search_path = public`.
- `instructor_subject() → subject enum` (null if not an instructor) — same.

**Policy shape per table (all implemented in the initial migration):**
- Admins: full access (via `is_admin()`).
- Instructors on `students`: SELECT where `subject_a = instructor_subject() OR subject_b = instructor_subject()`.
- Instructors on `student_notes`: SELECT/INSERT/UPDATE where `subject = instructor_subject()`.
- Instructors on `tasks`: SELECT where assigned to them, or matching their subject, or general (null), or created by them. INSERT any. UPDATE if creator or assignee.
- Instructors on `homeworks` / `homework_submissions`: scoped by subject.
- Instructors on `hours_entries` / `camp_attendance_days` / `hours_exports`: own rows only.
- `drive_sync_log`, `drive_permission_state`: admin-only.
- `cohorts`: SELECT for any authenticated staff (needed for current-year lookups); writes admin-only.
- `camps`: SELECT for any authenticated staff (needed for camp lookups from tasks/notes/hours); writes admin-only.
- `staff`: SELECT for any authenticated (roster visible); writes admin-only.

**Task-visibility rule is duplicated across `tasks`, `task_assignees`, `task_attachments` policies.** Acceptable for v1 (small data, small team). If the rule ever gains a fifth clause or a fourth table needs it, refactor to a `can_see_task(task_id)` `SECURITY DEFINER` helper.

**RLS enabled on every table** (verify via the "Automatic RLS" project setting + explicit `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` in migrations).

- **Grants ≠ RLS.** `service_role` bypasses RLS *policies* but still needs table-level `GRANT`s. If a table ever shows "permission denied for table X" (code 42501) from the admin client, it's a missing grant, not a policy bug. See §3.

---

## 10. Implementation phases (progress + remaining)

- ✅ **Phase 0** — Infrastructure setup (Supabase project, GCP project + OAuth client + refresh token + root Drive folder, Next.js scaffold, shadcn init, env vars)
- ✅ **Phase 1** — Database schema & RLS: initial migration written (`supabase/migrations/<timestamp>_initial_schema.sql`). Covers all §8 tables except attendance (§8.10). Applied.
- ✅ **Phase 2** — Auth + app shell (`/login`, `/auth/callback`, protected home, sign out)
- 🟡 **Phase 3 (partial)** — Drive wrapper + lazy folder creation done. `POST /api/upload` is now folded into Phase 5B (built with tasks/attachments — the first UI that needs it). `GET /api/photos/[type]/[id]` deferred to v1.1 photo UI. Permission-management explicitly out of scope for v1.
- 🟡 **Phase 4 (partial)** — Students shipped: roster (`/students`), read-only detail, CLI importer (`scripts/import-students.ts`, reconciling on identity triplet, emits photo report), Hebrew/RTL UI. Notes deferred to Phase 5C (needed camps first). Student edit UI (deactivate + subject change) deferred to Phase 7/8 (needs the homework backfill server function).
- 🟡 **Phase 5A** — Camps shipped: list grouped by month (`/camps`), read-only detail with placeholder sections for notes-during-camp and camp-scoped tasks, CLI importer (`scripts/import-camps.ts`, reconciling on `(cohort_year, camp_code)`, five-bucket plan with reactivation). Schema addition: `camps.camp_code` + partial unique index. Seed CSV `camps.csv` (14 rows) for 2026 cohort applied.
- ⏳ **Phase 5B** — Tasks + attachments (includes building `/api/upload` for the first time)
- ✅ Phase 5C — Notes shipped: `student_notes` upsert via server actions, slot model (§8.4), 
  camp page notes section (split into "still to write" / "written", mobile-first inline editor), 
  read-only historical notes on student profile. New shared helper `src/lib/auth/current-staff.ts`. 
  No new migration required. Hint badge on /camps list deferred.
- ⏳ **Phase 6** — Hours + camp attendance + XLSX export
- ⏳ **Phase 7** — Homework submissions (pre-creation server function, subject-change backfill server function)
- ⏳ **Phase 8** — Admin & staff management  ← **next session**
- ⏳ **Phase 9** — Attendance (`camp_sessions` design + implementation)
- ⏳ **Phase 10** — PWA polish
- ⏳ **Phase 11** — Deployment

---

## 11. Open questions

**Visual aliveness / dashboard pass (candidate for an upcoming session)**
Current state: `/` is a debug page ("Signed in as [UUID]"); the rest is tidy but reads as shadcn-starter + content. Three priorities identified, in order of impact:

1. **Replace `/` with a real staff dashboard.** Biggest aliveness win and real daily utility. Draft content: greeting ("Hi [first_name]" — may need `full_name` split or a dedicated `display_name` field), next camp card with countdown, your open tasks (post-5B), notes-still-to-write count, soft cohort stats. Must happen before onboarding the other ~10 staff for real feedback.
2. **Accent color pass.** Pick a single accent (candidates: deep indigo, warm teal) and retune `--primary` in `globals.css`. Thread through headings, primary buttons, active filter chips, "today"/"upcoming" badges. Nova preset makes this a one-file change.
3. **Camp card visual distinction.** Colored left-border by `camp_type` (split tinted by subject, study-day by cluster, regular neutral, closing accent); "היום"/"השבוע"/"בעוד X ימים" badge on upcoming camps; hover lift.

Minor polish to bundle in with #2 or #3: lucide icons on section headers; larger H1s with Hebrew-friendly letter-spacing; soft card shadows; proper empty-states (muted icon + one line, not just gray text).

Note: distinct from Phase 10 (PWA polish = service worker, install prompt, offline). This is pre-handoff product feel.

**Attendance & camp sessions (deferred to a dedicated session ~1 month out)**
- Session creation timing (pre-planned vs ad-hoc)
- Full session schema (title, times, location, instructor, subject)
- Attendance states (present/absent, or richer?)
- Who marks attendance
- Expected vs actual attendance modeling
- Live "where are they now" view or historical only?

**Camp deactivation with dependent data (revisit during Phase 5B/6/7)**
Once notes / tasks / attendance days reference a camp, the current unconditional soft-delete on reconcile becomes dangerous — an accidental removal from the CSV would orphan real data (visible in the DB but disconnected from the camp in the UI). Options when we get there: block soft-delete if dependent rows exist, require a `--force` flag, or move to explicit deactivation via admin action rather than reconcile-by-absence. Not urgent for v1 since dependent data doesn't exist yet.

**Cohort query helpers colocation (minor housekeeping)**
`listCohortYears` and `getCurrentCohortYear` currently live in `src/lib/students/queries.ts` and are cross-imported by camps. If a third consumer appears (staff? attendance?), move them to `src/lib/cohorts/queries.ts`.

**v2 / post-handoff items** (not blocking v1)
- Admin UI for student CSV import (must-have before dev handoff for the 2027 cohort import).
- Admin UI for camp CSV import (same reasoning).
- Manual single-camp create/edit form (only if admins request it — reconciling importer covers most cases).
- Annual cohort rollover workflow (returning staff → copy photos forward or re-upload).
- Drive permission reconciliation admin action.
- Direct-Drive-upload photo reconciliation (filename-convention matcher; teed up by the photo-report CSVs the importers emit).

---

## 12. Workflow going forward

- **One conversation per phase.** Start each new session by pasting this file.
- **Update this file at the end of each session** with new decisions.
- **Commit often.** Every working milestone = git commit.
- **Verify version-specific facts by web search**, not from Claude's training data (Next.js APIs, Supabase features, etc.).

---

*Last updated: end of Phase 5C session — notes shipped. Added slot model to §8.4 defining 
(student, subject) eligibility pairs per camp type; study-day cluster A/B means everyone's 
subject_a (resp. subject_b), not a cluster-vs-student-slot semantic. Edit/soft-delete gated 
to author_id or admin, enforced in server actions (RLS unchanged). Lookup-then-write pattern 
accepted over ON CONFLICT because authorization needs the existing row. Introduced 
src/lib/auth/current-staff.ts for the is_admin + instructor_subject lookup reused by queries 
and actions. Hint badge for camps list deferred — needs an aggregate query (RPC or view) and 
isn't worth the complexity against a ~10-camp-per-year dataset. Also captured in §11 a 
visual-aliveness / dashboard pass as a candidate session (dashboard-at-/ is the biggest win 
and prerequisite for real staff onboarding). Next session: three live options — Phase 5B 
(tasks + attachments + /api/upload), Phase 8 (admin & staff management, unblocks inviting 
the real team), or the visual pass (dashboard-first). Pick based on which blocker matters 
most: real file workflows, real users, or real first-impression.*