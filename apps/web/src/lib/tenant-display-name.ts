/**
 * Locale-resolved institutional display name for the active deployment.
 *
 * Issue #527: the first-run opening screen names the institution the student
 * is enrolled at. The name is the tenant config's display name — the same
 * value every other brand surface reads (spec 052 / spec 065: the tenant
 * config's `displayName` lands in the `faculty` i18n namespace per locale,
 * `apps/web/src/app/layout.tsx` and the footer read it the same way).
 *
 * Unset (no `NEXT_PUBLIC_FACULTY`, an unknown id, or a blank value) returns
 * `null` so the caller uses the localized fallback from the `onboarding`
 * namespace — no copy is hardcoded outside the message files.
 *
 * Non-React module with static JSON imports (resolveJsonModule), same
 * discipline as `@/lib/ai/prompt-brand.ts`.
 */

import { resolveFacultyPresetIdFromEnv } from "masarx-shared";
import arFaculty from "masarx-shared/messages/ar/faculty.json";
import enFaculty from "masarx-shared/messages/en/faculty.json";

type FacultyDisplayTable = Record<string, { displayName?: string }>;

/**
 * The active tenant's display name for `locale`, or `null` when unset.
 * Locale prefix pick mirrors the codebase convention ("ar" prefix → ar
 * table, else en).
 */
export function resolveTenantDisplayName(locale?: string): string | null {
  const facultyId = resolveFacultyPresetIdFromEnv();
  if (!facultyId) return null;

  const table: FacultyDisplayTable = (locale || "ar")
    .toLowerCase()
    .startsWith("ar")
    ? arFaculty
    : enFaculty;

  const value = table[facultyId]?.displayName;
  const trimmed = typeof value === "string" ? value.trim() : "";
  return trimmed || null;
}
