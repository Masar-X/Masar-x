/**
 * Student progress aggregation for the profile "My numbers" section (#500,
 * spec 074). Pure functions: no React, no Supabase — the web hook maps
 * PostgREST rows into the input shape and these helpers do the arithmetic.
 *
 * Terminology (#500): a "finished attempt" is a quiz_attempts row with
 * finished_at set — attempts are inserted unscored and graded atomically
 * server-side (spec 030). Score percentages use score / total_questions;
 * attempts with total_questions 0 carry no percent.
 */

/** Minimal attempt shape the helpers need. `subject` comes from the
 * quizzes(subject) embed: null when the quiz row is gone or has no subject
 * (old/local quick quizzes stay unattributed). */
export interface AttemptInput {
  score: number;
  total_questions: number;
  finished_at: string | null;
  created_at: string;
  subject: string | null;
}

export interface AttemptSummary {
  finishedCount: number;
  averagePercent: number | null;
  bestPercent: number | null;
}

export interface WeekBucket {
  /** 0 = the 7 days ending now; grows into the past. */
  weeksAgo: number;
  /** All attempts started in the bucket (keyed on created_at, per #500). */
  attempts: number;
  /** Average percent over FINISHED attempts in the bucket; null when none. */
  averagePercent: number | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Academic year a date falls in (#529), as the starting calendar year of that
 * academic year: 2026 means 2026/2027. The academic year starts in September,
 * so January–August belong to the year that began the previous September. The
 * database stores the same label on a term-scoped subject override, and the
 * two must agree or an override lands in a term nobody reads.
 */
export const ACADEMIC_YEAR_START_MONTH = 9;

export function academicYearOf(date: Date = new Date()): number {
  const year = date.getFullYear();
  return date.getMonth() + 1 >= ACADEMIC_YEAR_START_MONTH ? year : year - 1;
}

/** Percent for one attempt, or null when it carries no scorable total. */
function attemptPercent(attempt: AttemptInput): number | null {
  if (attempt.total_questions <= 0) return null;
  return Math.round((attempt.score / attempt.total_questions) * 100);
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round(
    values.reduce((sum, value) => sum + value, 0) / values.length,
  );
}

export function summarizeAttempts(attempts: AttemptInput[]): AttemptSummary {
  const finished = attempts.filter((attempt) => attempt.finished_at !== null);
  const percents = finished
    .map(attemptPercent)
    .filter((percent): percent is number => percent !== null);
  return {
    finishedCount: finished.length,
    averagePercent: mean(percents),
    bestPercent: percents.length === 0 ? null : Math.max(...percents),
  };
}

/** Distinct non-null subjects the attempts came from. */
export function distinctSubjects(attempts: AttemptInput[]): string[] {
  return [
    ...new Set(
      attempts
        .map((attempt) => attempt.subject)
        .filter((subject): subject is string => subject !== null && subject !== ""),
    ),
  ];
}

/**
 * Split the distinct attempted subjects into this term's catalog and the rest
 * (#516). The subjects tile counts only catalog subjects the student actually
 * attempted (the "N of M this term" coverage signal); subjects outside the
 * declared level+semester catalog stay visible as a separate hint, and
 * attempts outside the catalog still count in Exams.
 */
export function splitSubjectsByTerm(
  attemptedSubjects: string[],
  catalog: string[],
): { inTerm: string[]; outsideTerm: string[] } {
  const catalogSet = new Set(catalog);
  const inTerm: string[] = [];
  const outsideTerm: string[] = [];
  for (const subject of attemptedSubjects) {
    if (catalogSet.has(subject)) {
      inTerm.push(subject);
    } else {
      outsideTerm.push(subject);
    }
  }
  return { inTerm, outsideTerm };
}

/**
 * Material completion ratio as a percentage (#500 block 3). UNITS NOTE:
 * user_progress.content_id is a raw content-item id (summaries/videos/
 * files/exams) while the denominator is the lecture count of the student's
 * subjects — one progress row is not one lecture, so the value can exceed
 * 100 (spec 074 §7, owner-amendable). No clamping: the raw ratio plus both
 * counts is what the section displays.
 */
export function completionRatio(
  completedCount: number,
  totalCount: number,
): number | null {
  if (totalCount <= 0) return null;
  return Math.round((completedCount / totalCount) * 100);
}

/**
 * Rolling 7-day buckets ending at `now` (spec 074 §7 decision 2): bucket k
 * covers (now - (k+1) weeks, now - k weeks]. Attempts older than the window
 * are excluded; attempts stamped in the future clamp to the current bucket
 * (client/server clock skew). Buckets come back oldest-first.
 */
export function weeklyTrend(
  attempts: AttemptInput[],
  options: { weeks?: number; now?: Date } = {},
): WeekBucket[] {
  const weeks = options.weeks ?? 4;
  const now = (options.now ?? new Date()).getTime();
  const buckets: WeekBucket[] = Array.from({ length: weeks }, (_, position) => ({
    weeksAgo: weeks - 1 - position,
    attempts: 0,
    averagePercent: null,
  }));
  const percentsByPosition: number[][] = Array.from({ length: weeks }, () => []);
  for (const attempt of attempts) {
    const age = now - new Date(attempt.created_at).getTime();
    if (Number.isNaN(age)) continue;
    const index = age <= 0 ? 0 : Math.floor(age / WEEK_MS);
    if (index >= weeks) continue;
    const position = weeks - 1 - index;
    buckets[position].attempts += 1;
    if (attempt.finished_at !== null) {
      const percent = attemptPercent(attempt);
      if (percent !== null) percentsByPosition[position].push(percent);
    }
  }
  return buckets.map((bucket, position) => ({
    ...bucket,
    averagePercent: mean(percentsByPosition[position]),
  }));
}
