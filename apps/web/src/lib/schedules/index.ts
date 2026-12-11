/**
 * Static schedules accessor (spec 034 → spec 047).
 *
 * The timetable JSONs + structural parsing live in `masarx-shared/schedules`
 * (single source of truth shared with mobile). This module stays as a thin
 * re-export so every existing import keeps working.
 *
 * Issue #427: this re-exports the LAZY entry — the default cohort only, with
 * the other three behind `loadScheduleSheet()`. Do not add a re-export of
 * `masarx-shared/schedules/all` here: that would put every cohort back into
 * the route's first load. Consumers that genuinely need all four (tests,
 * scripts) import `masarx-shared/schedules/all` directly.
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
