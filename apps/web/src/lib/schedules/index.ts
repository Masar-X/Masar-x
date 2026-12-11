/**
 * Static schedules accessor (spec 034 → spec 047 → #427).
 *
 * The timetable JSONs + structural parser live in `masarx-shared/schedules`
 * (single source of truth shared with mobile). This module stays a thin
 * re-export so every existing import keeps working — but it re-exports the
 * LAZY entry: the default cohort is bundled, the other cohorts are fetched
 * on demand, and no Zod runs in the browser.
 */
export {
  SCHEDULE_COHORTS,
  defaultScheduleSheet,
  loadScheduleSheet,
  detectBlocks,
  headerRowIndex,
  splitDays,
  cellParts,
  subjectColorIndex,
  timeSlotHour,
  todayDayName,
  matchesDay,
  weekdayKeyOf,
  WEEKDAY_KEYS,
  extractBlockLabel,
} from "masarx-shared/schedules";
export type {
  ScheduleCohortId,
  ScheduleSheet,
  ScheduleSet,
  ScheduleBlock,
  ScheduleDayGroup,
  ScheduleCellParts,
  WeekdayKey,
} from "masarx-shared/schedules";
