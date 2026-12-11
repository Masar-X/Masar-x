/**
 * Eager, schema-validated access to all four cohorts (issue #427).
 *
 * Kept separate from `./index.ts` so the web route can stay on the lazy
 * entry: importing this module pulls every timetable JSON and runs the Zod
 * parse at module scope, which is right for a single-bundle consumer
 * (mobile) and for tests, and wrong for a page that renders one cohort.
 */
import f1 from "./data/timetable-2026-27-f1.json";
import f2 from "./data/timetable-2026-27-f2.json";
import f3 from "./data/timetable-2026-27-f3.json";
import f4 from "./data/timetable-2026-27-f4.json";
import { ScheduleSetSchema, type ScheduleSheet } from "../types/schemas";

export * from "./parser";
export type { ScheduleSheet, ScheduleSet } from "../types/schemas";

const parsed = ScheduleSetSchema.safeParse({
  sheets: [f1, f2, f3, f4],
});
if (!parsed.success) {
  throw new Error(`Invalid schedules data: ${parsed.error.message}`);
}

/** Schema-validated set of the 4 cohort sheets (f1..f4). */
export const scheduleSet = parsed.data;
/** Convenience accessor — the sheets in cohort order. */
export const scheduleSheets: ScheduleSheet[] = parsed.data.sheets;
