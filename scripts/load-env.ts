/**
 * Load .env files for CLI scripts.
 *
 * Next.js auto-loads .env.local at runtime, but standalone tsx scripts do not.
 * This module is imported first by every script so env vars are populated
 * before any downstream module (e.g. the Supabase admin client) reads them.
 *
 * ESM evaluation order note: this only works because it's a *separate module*
 * that scripts import ahead of the admin client. Calling dotenv inline in
 * import-students.ts between imports would run AFTER all imports have been
 * resolved and their modules evaluated, defeating the purpose.
 *
 * Precedence matches Next.js: .env.local overrides .env, and pre-set process
 * env vars (e.g. from the shell) override both.
 */

import { config } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

for (const filename of ['.env.local', '.env']) {
  const path = resolve(process.cwd(), filename);
  if (existsSync(path)) {
    config({ path, override: false });
  }
}