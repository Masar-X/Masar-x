"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useEffectiveSubjects } from "@/hooks/useEffectiveSubjects";
import useMyNumbers from "@/hooks/useMyNumbers";
import useSubjectLectureCounts from "@/hooks/useSubjectLectureCounts";
import {
  completionRatio,
  distinctSubjects,
  splitSubjectsByTerm,
  summarizeAttempts,
  weeklyTrend,
} from "masarx-shared/progress";

// Oldest bucket first, matching weeklyTrend's ordering.
const WEEK_KEYS = ["week3", "week2", "week1", "week0"] as const;

const DASH = "—";

function percentOrDash(percent: number | null): string {
  return percent === null ? DASH : percent + "%";
}

function StatTile({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="p-7 bg-slate-50 dark:bg-white/[0.02] rounded-[2.5rem] border border-slate-100 dark:border-white/5">
      <p className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-2">
        {label}
      </p>
      <p className="font-black text-slate-900 dark:text-white text-xl tracking-tight">
        {value}
      </p>
      {hint ? (
        <p className="text-xs font-bold text-slate-400 dark:text-slate-500 mt-1">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/**
 * "My numbers" section of the profile page (#500, spec 074): finished
 * attempts, average/best score, subjects covered this term (catalog subjects
 * attempted, with out-of-term subjects shown beside it, #516), material
 * ratio, and the four-week trend. Visuals follow the ActivityLogSection tile
 * conventions (T-011b split).
 *
 * Data comes from user-scoped hooks (#421 keys) plus the shared useSubjects
 * cache; aggregation is memoized (spec 063). Loading and error render
 * em-dash placeholders — the sibling sections have no spinners, and the page
 * already gates on authLoading. The two reads fail separately (#518): the
 * attempts read gates the exam and subjects tiles, while the lecture-count
 * read gates only the material tile — its percentage dashes, the completed
 * count stays visible and the unavailable lectures hint is omitted. The
 * material ratio may exceed 100% (units note in masarx-shared/progress), so
 * both counts stay visible beside it.
 *
 * #529: the subjects tile reads the derived effective-subject list
 * (useEffectiveSubjects) — the cohort catalog plus this term's adds minus this
 * term's hides — so an added subject counts as in-term and a hidden one drops
 * out of the denominator, the same list the home feed and the subjects page
 * read.
 *
 * #531: the subjects tile still tells an empty list apart from a failed read.
 * It reads the query's own error instead of inferring failure from an empty
 * array, and the derived hook reports whether the academic profile read failed
 * and whether a term is declared at all. A failed read dashes the tile with no
 * in-term / outside-term hint (we cannot know either list), while a student
 * with no declared term gets a stated "no level or semester declared yet"
 * hint — not a bare dash, not a 0 count. A failed profile read leaves the
 * academic fields at their null defaults, so the hook's fetchFailed is the only
 * thing that separates "unknown" from "no term declared"; that state dashes
 * the tile with no hint.
 */
export function MyNumbersSection() {
  const t = useTranslations("profile");
  const { data, isLoading, isError } = useMyNumbers();
  // #529: the tile reads the derived effective-subject list — the cohort
  // catalog plus this term's adds minus this term's hides — so it agrees with
  // the home feed and the subjects page instead of re-deriving the list from a
  // level+semester catalog query. #531: the hook also reports whether the
  // profile read failed and whether a term is declared at all, because an
  // empty list means different things in those two states.
  const {
    subjects: effectiveSubjects,
    loading: subjectsLoading,
    isError: subjectsError,
    // #531: a failed profile read leaves the academic fields at their null
    // defaults, so the hook's own failure flag is the only thing that
    // separates "unknown" from "no term declared".
    fetchFailed: academicFetchFailed,
    academicLoading,
    termDeclared,
  } = useEffectiveSubjects();

  const catalogNames = useMemo(
    () => effectiveSubjects.map((subject) => subject.name),
    [effectiveSubjects],
  );
  // #521 carry-over: the subjects tile is only meaningful against a catalog
  // that has settled. #531 splits the states that used to share one dash.
  const catalogPending = academicLoading || subjectsLoading;
  // A failed read: the query's own error, not an inference from [].
  const catalogFailed = !catalogPending && subjectsError;
  // A failed profile read is not an undeclared term: dash it rather than name
  // a missing term the student may have declared.
  const academicFailed = !catalogPending && academicFetchFailed;
  // No declared term is a legitimate empty catalog, and it gets a stated
  // state rather than a bare dash (or a misleading 0 count).
  const noTermDeclared =
    !catalogPending && !catalogFailed && !academicFailed && !termDeclared;
  // #521: a declared term that settles an empty catalog still dashes — with
  // no failure to point at, "0 of 0 this term" would read as a real coverage
  // result.
  const catalogEmpty =
    !catalogPending &&
    !catalogFailed &&
    termDeclared &&
    catalogNames.length === 0;
  const catalogUnavailable = catalogFailed || academicFailed || catalogEmpty;
  const lectureCounts = useSubjectLectureCounts(catalogNames);

  const attempts = useMemo(() => data?.attempts ?? [], [data]);
  const summary = useMemo(() => summarizeAttempts(attempts), [attempts]);
  const covered = useMemo(() => distinctSubjects(attempts), [attempts]);
  // #516: the tile measures this term's coverage — only catalog subjects
  // count in the numerator; the rest stay visible as a separate hint.
  const { inTerm, outsideTerm } = useMemo(
    () => splitSubjectsByTerm(covered, catalogNames),
    [covered, catalogNames],
  );
  const trend = useMemo(() => weeklyTrend(attempts), [attempts]);

  const progressCount = data?.progressIds.length ?? 0;
  const lectureTotal = useMemo(
    () =>
      catalogNames.reduce(
        (sum, name) => sum + (lectureCounts.data?.[name] ?? 0),
        0,
      ),
    [catalogNames, lectureCounts.data],
  );
  const materialPercent = completionRatio(progressCount, lectureTotal);

  // #518: the two reads fail separately. The attempts read (isLoading/
  // isError) gates the exam and subjects tiles; the lecture-count read gates
  // only the material tile. The empty state waits for both to settle.
  const attemptsPending = isLoading || isError;
  const lecturePending =
    lectureCounts.isLoading || lectureCounts.isError;
  const isEmpty =
    !attemptsPending &&
    !lecturePending &&
    attempts.length === 0 &&
    progressCount === 0;

  const materialHint =
    attemptsPending || catalogUnavailable || noTermDeclared || lecturePending
      ? attemptsPending
        ? ""
        : t("myNumbers.itemsCompleted", { count: progressCount })
      : t("myNumbers.itemsCompleted", { count: progressCount }) +
        " · " +
        t("myNumbers.lecturesAvailable", { count: lectureTotal });

  return (
    <section>
      <h2 className="text-xl font-black text-slate-900 dark:text-white mb-6 flex items-center gap-3">
        <span className="w-2 h-8 bg-brand-blue rounded-full shadow-[0_0_15px_rgba(var(--brand-blue),0.5)]" />
        {t("myNumbers.heading")}
      </h2>
      {isEmpty ? (
        <div className="p-7 bg-slate-50 dark:bg-white/[0.02] rounded-[2.5rem] border border-slate-100 dark:border-white/5 font-bold text-slate-500 dark:text-slate-400">
          {t("myNumbers.noData")}
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid sm:grid-cols-3 gap-5">
            <StatTile
              label={t("myNumbers.examsFinished")}
              value={attemptsPending ? DASH : String(summary.finishedCount)}
            />
            <StatTile
              label={t("myNumbers.averageScore")}
              value={attemptsPending ? DASH : percentOrDash(summary.averagePercent)}
            />
            <StatTile
              label={t("myNumbers.bestScore")}
              value={attemptsPending ? DASH : percentOrDash(summary.bestPercent)}
            />
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            <StatTile
              label={t("myNumbers.subjectsCovered")}
              value={
                attemptsPending ||
                catalogPending ||
                catalogUnavailable ||
                noTermDeclared
                  ? DASH
                  : String(inTerm.length)
              }
              hint={
                catalogPending || catalogUnavailable
                  ? undefined
                  : noTermDeclared
                    ? t("myNumbers.noTermDeclared")
                    : t("myNumbers.subjectsThisTerm", {
                        count: effectiveSubjects.length,
                      }) +
                      (outsideTerm.length > 0
                        ? " · " +
                          t("myNumbers.subjectsOutsideTerm", {
                            count: outsideTerm.length,
                          })
                        : "")
              }
            />
            <StatTile
              label={t("myNumbers.materialProgress")}
              value={
                attemptsPending || lecturePending
                  ? DASH
                  : percentOrDash(materialPercent)
              }
              hint={materialHint}
            />
          </div>
          <div className="p-7 bg-slate-50 dark:bg-white/[0.02] rounded-[2.5rem] border border-slate-100 dark:border-white/5">
            <p className="text-[11px] font-black text-slate-400 uppercase tracking-[0.2em] mb-4">
              {t("myNumbers.trend")}
            </p>
            <ul className="space-y-3">
              {trend.map((bucket, position) => (
                <li
                  key={bucket.weeksAgo}
                  className="flex items-center justify-between gap-4 text-sm font-bold text-slate-600 dark:text-slate-300"
                >
                  <span>{t("myNumbers." + WEEK_KEYS[position])}</span>
                  <span className="flex items-center gap-3">
                    <span>
                      {t("myNumbers.attemptsCount", { count: bucket.attempts })}
                    </span>
                    <span className="text-slate-400 dark:text-slate-500">
                      {bucket.averagePercent === null
                        ? DASH
                        : t("myNumbers.averagePercent", {
                            percent: bucket.averagePercent,
                          })}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
