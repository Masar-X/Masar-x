/**
 * Static schedules data + structural parser (spec 047).
 *
 * The timetables are extracted from the public group Google Sheets by the
 * drive-materials sandbox pipeline (gviz CSV) and stored here as build-time
 * assets — same doctrine as the materials manifest (spec 033) and the
 * original spec 034 placement in apps/web (moved here so mobile consumes
 * the same validated data).
 *
 * Data shape — two editions the parser must both read:
 *
 * 2025-26 (gviz CSV): row 0 = banner / block labels (a banner may embed a
 *   block label after "أرقام الفصول"), row 1 = section numbers, rows 2.. =
 *   [اليوم, الوقت, …section cells] per block, the day cell filled only on
 *   the first row of each day, one distinct time label per slot.
 *
 * 2026-27 نهائي print (xlsx, merge-resolved at extraction): rows 0-2 = a
 *   3-row banner (empty in the exported grid), row 3 = the header (اليوم /
 *   الوقت + one program label per block), row 4 = section numbers, then six
 *   12-row day groups. The day name and ONE time label ("08 - 09") sit only
 *   on the group's first row; sessions below are merged cells spanning rows
 *   and section columns; the day column of blocks 2..n carries no day names
 *   and trailing rows are empty padding. Junk row-index numbers from the
 *   compilation are kept verbatim (fidelity doctrine).
 *
 * Parsing doctrine (inherited from spec 034): structure only — cell TEXT is
 * never split into semantic fields. `cellParts` merely normalizes
 * whitespace/newlines for presentation; the union of (block, section, row)
 * lookups reproduces every non-empty body cell (unit-tested).
 *
 * Performance doctrine (issue #427): this entry ships the DEFAULT cohort
 * only. The other three are `import()`ed on demand and cached, so a visitor
 * who never opens a tab never downloads, parses or holds that cohort's
 * JSON. The eager, schema-validated set still exists for the consumers that
 * genuinely need all four (mobile has a single bundle anyway) — import it
 * from `masarx-shared/schedules/all`. Validation lives there, out of the
 * browser, and `__tests__/schedules-parser.test.ts` keeps the real assets
 * honest.
 */
import type { ScheduleSheet } from "../types/schemas";
import f1 from "./data/timetable-2026-27-f1.json";

export * from "./parser";
export type { ScheduleSheet, ScheduleSet } from "../types/schemas";

/** The four cohorts, in tab order. `sheetId` is the i18n key for the label. */
export const SCHEDULE_COHORTS = [
  { id: "f1", sheetId: "timetable-2026-27-f1" },
  { id: "f2", sheetId: "timetable-2026-27-f2" },
  { id: "f3", sheetId: "timetable-2026-27-f3" },
  { id: "f4", sheetId: "timetable-2026-27-f4" },
] as const;

export type ScheduleCohortId = (typeof SCHEDULE_COHORTS)[number]["id"];

/** The cohort every surface renders first — the only sheet in this entry's graph. */
export const defaultScheduleSheet = f1 as unknown as ScheduleSheet;

const COHORT_LOADERS: Record<Exclude<ScheduleCohortId, "f1">, () => Promise<{ default: unknown }>> = {
  f2: () => import("./data/timetable-2026-27-f2.json"),
  f3: () => import("./data/timetable-2026-27-f3.json"),
  f4: () => import("./data/timetable-2026-27-f4.json"),
};

const loaded = new Map<ScheduleCohortId, ScheduleSheet>([["f1", defaultScheduleSheet]]);

/**
 * Resolve a cohort's sheet, fetching its chunk the first time it is asked
 * for. Repeat calls are served from the module-level cache, so switching
 * back to a tab is synchronous in practice.
 */
export async function loadScheduleSheet(id: ScheduleCohortId): Promise<ScheduleSheet> {
  const cached = loaded.get(id);
  if (cached) return cached;
  const { default: sheet } = await COHORT_LOADERS[id as Exclude<ScheduleCohortId, "f1">]();
  const resolved = sheet as ScheduleSheet;
  loaded.set(id, resolved);
  return resolved;
}
