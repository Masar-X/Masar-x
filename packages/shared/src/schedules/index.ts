/**
 * Static schedules data (spec 034 → spec 047) — lazy cohort entry.
 *
 * The timetables are extracted from the public group Google Sheets by the
 * drive-materials sandbox pipeline (gviz CSV) and stored here as build-time
 * assets — same doctrine as the materials manifest (spec 033).
 *
 * This entry statically imports ONLY the default cohort (f1, the sheet the
 * /schedules page renders before the user picks a tab). The other cohorts are
 * `import()`-ed on demand, so a surface that shows one cohort does not ship
 * all four JSONs. Structural parsing lives in `./parser` (pure functions, no
 * data and no Zod in the import graph); the shape of the raw JSONs is
 * validated in the test suite and by the extraction pipeline, not in the
 * browser. `masarx-shared/schedules/all` keeps the eager, schema-validated
 * `scheduleSheets` array for consumers that ship the whole dataset anyway
 * (mobile) and for the tests.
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
 */
import type { ScheduleSheet } from "../types/schemas";
import f1 from "./data/timetable-2026-27-f1.json";

export * from "./parser";
export type { ScheduleSheet, ScheduleSet } from "../types/schemas";

/**
 * Cohorts in sheet order — the tab order on /schedules. `sheetId` is the
 * sheet's own id in the JSON and the i18n message key for its tab label.
 */
export const SCHEDULE_COHORTS = [
  { id: "f1", sheetId: "timetable-2026-27-f1" },
  { id: "f2", sheetId: "timetable-2026-27-f2" },
  { id: "f3", sheetId: "timetable-2026-27-f3" },
  { id: "f4", sheetId: "timetable-2026-27-f4" },
] as const;
export type ScheduleCohortId = (typeof SCHEDULE_COHORTS)[number]["id"];

/** Sheet rendered before the user picks a tab (spec 034 default). */
export const defaultScheduleSheet: ScheduleSheet = f1;

type LazyCohortId = Exclude<ScheduleCohortId, "f1">;

const COHORT_LOADERS: Record<LazyCohortId, () => Promise<{ default: ScheduleSheet }>> = {
  f2: () => import("./data/timetable-2026-27-f2.json"),
  f3: () => import("./data/timetable-2026-27-f3.json"),
  f4: () => import("./data/timetable-2026-27-f4.json"),
};

const loaded = new Map<ScheduleCohortId, ScheduleSheet>([["f1", f1]]);

/**
 * Load one cohort's sheet, fetching its chunk on first use. Cached per id so
 * a tab switch back to an already-seen cohort is synchronous in effect.
 */
export async function loadScheduleSheet(id: ScheduleCohortId): Promise<ScheduleSheet> {
  const cached = loaded.get(id);
  if (cached) return cached;
  const { default: sheet } = await COHORT_LOADERS[id as LazyCohortId]();
  loaded.set(id, sheet);
  return sheet;
}
