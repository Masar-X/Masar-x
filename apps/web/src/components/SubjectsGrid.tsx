import { BookOpen } from "lucide-react";
import { SUBJECT_ICONS } from "../constants/subjects";
import { useSubjects, type Subject } from "../hooks/useSubjects";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import { Skeleton } from "./ui/Skeleton";

import { motion, useReducedMotion } from "framer-motion";

// Phase 1 of refactor/decouple-trw-subjects:
// SubjectsGrid is academic-only. The previous `is_academic` prop was a
// tri-state leak from the legacy subjects table that conflated TRW content
// with academic subjects. TRW now lives behind /non-academic and uses
// useTRWCategories + useTRWMembership — not this component.
interface SubjectsGridProps {
  onSubjectClick?: (subjectName: string) => void;
  showOnlyOnHome?: boolean;
  /**
   * Spec 034: optional pre-fetched list (e.g. the /subjects page's
   * all-levels fetch filtered by its level tabs). When omitted the grid
   * fetches its own profile-scoped list, exactly as before.
   *
   * #574: when provided, the grid takes the loading and error state of THAT
   * list from the caller instead of starting (and reporting) a second read.
   */
  subjects?: Subject[];
  /** #574: the read behind `subjects` is still pending. */
  loading?: boolean;
  /** #574: the read behind `subjects` failed. */
  isError?: boolean;
  /**
   * #530: optional per-card action (the "hide from this term" control). The
   * card itself stays a button, so the action is rendered as a sibling in a
   * positioned wrapper instead of nesting interactive elements.
   */
  renderSubjectAction?: (subject: Subject) => React.ReactNode;
}

export function SubjectsGrid(props: SubjectsGridProps) {
  if (props.subjects !== undefined) {
    return (
      <SubjectsGridContent
        {...props}
        subjects={props.subjects}
        loading={props.loading ?? false}
        isError={props.isError ?? false}
      />
    );
  }
  return <ScopedSubjectsGrid {...props} />;
}

function ScopedSubjectsGrid(props: SubjectsGridProps) {
  const { subjects, loading, isError } = useSubjects();
  return (
    <SubjectsGridContent
      {...props}
      subjects={subjects}
      loading={loading}
      isError={isError}
    />
  );
}

function SubjectsGridContent({
  onSubjectClick,
  showOnlyOnHome = false,
  subjects,
  loading,
  isError,
  renderSubjectAction,
}: SubjectsGridProps & {
  subjects: Subject[];
  loading: boolean;
  isError: boolean;
}) {
  const locale = useLocale();
  const router = useRouter();
  const shouldReduceMotion = useReducedMotion();
  const tSubjects = useTranslations("subjects");

  // Spec 013: the DB query already filters by the student's effective
  // semester (profile-driven) — no client-side semester re-filter here.
  const filteredSubjects = subjects.filter((s) => {
    if (showOnlyOnHome && !s.show_on_home) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="modern-card p-6 w-full min-h-[160px] flex flex-col items-center justify-center">
            <div className="text-center flex flex-col items-center justify-center h-full w-full">
              <Skeleton className="w-14 h-14 rounded-2xl mb-4" />
              <Skeleton className="h-5 rounded-lg w-3/4 mt-auto" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  // #574: a failed read gets its own message — never the "no subjects" copy,
  // which would claim the catalog is empty when it is actually unknown.
  if (isError) {
    return (
      <div role="alert" className="text-center py-16 flex flex-col items-center">
        <div className="w-20 h-20 bg-rose-50 dark:bg-rose-900/20 rounded-3xl flex items-center justify-center mb-6">
          <BookOpen className="w-10 h-10 text-rose-400" />
        </div>
        <p className="text-slate-600 dark:text-slate-300 font-bold max-w-sm">
          {tSubjects("loadError")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <motion.div
        initial="hidden"
        animate="show"
        variants={
          shouldReduceMotion
            ? { hidden: { opacity: 0 }, show: { opacity: 1 } }
            : {
                hidden: { opacity: 0 },
                show: {
                  opacity: 1,
                  transition: {
                    staggerChildren: 0.05,
                    delayChildren: 0.1,
                  },
                },
              }
        }
        className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6"
      >
        {filteredSubjects.map((subject) => {
          const IconComponent = SUBJECT_ICONS[subject.name] || BookOpen;

          const displayName =
            locale === "en" && subject.name_en ? subject.name_en : subject.name;

          const card = (
            <motion.button
              variants={
                shouldReduceMotion
                  ? { hidden: {}, show: {} }
                  : { hidden: { opacity: 0 }, show: { opacity: 1 } }
              }
              whileHover={
                !shouldReduceMotion && !subject.isOptimistic
                  ? { scale: 1.05, translateY: -4 }
                  : {}
              }
              whileTap={!subject.isOptimistic ? { scale: 0.95 } : {}}
              onClick={() => !subject.isOptimistic && onSubjectClick?.(subject.name)}
              className={`modern-card p-6 transition-[colors,transform,box-shadow,border-color,outline-color] duration-300 w-full flex flex-col items-center justify-center min-h-[160px] outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900 focus-visible:border-brand-blue/60
                ${subject.isOptimistic
                  ? "opacity-60 cursor-not-allowed border-dashed border-brand-blue/30 animate-pulse"
                  : "cursor-pointer group hover:border-brand-blue/50"
                }`}
              type="button"
              data-testid="subject-card"
            >
              <div className="text-center flex flex-col items-center justify-center h-full w-full">
                <div className={`w-14 h-14 bg-brand-blue/10 rounded-2xl flex items-center justify-center mx-auto mb-4 transition-[colors,transform] duration-300 shrink-0
                  ${!subject.isOptimistic ? "group-hover:bg-brand-blue/20 group-hover:scale-110" : ""}`}>
                  <IconComponent className="w-7 h-7 text-brand-blue" />
                </div>
                <h3 className={`text-sm sm:text-base font-bold transition-colors line-clamp-2 text-center mt-auto
                  ${subject.isOptimistic ? "text-slate-400" : "text-slate-900 dark:text-white group-hover:text-brand-blue"}`}>
                  {displayName}
                  {subject.isOptimistic && (
                    <span className="block text-[10px] mt-1 font-medium animate-pulse">
                      {tSubjects("optimisticSaving")}
                    </span>
                  )}
                </h3>
              </div>
            </motion.button>
          );

          if (!renderSubjectAction) {
            return <div key={subject.id}>{card}</div>;
          }

          return (
            <div key={subject.id} className="relative">
              {card}
              <div className="absolute end-2 top-2">
                {renderSubjectAction(subject)}
              </div>
            </div>
          );
        })}
      </motion.div>

      {filteredSubjects.length === 0 && (
        <div className="text-center py-16 flex flex-col items-center">
          <div className="w-20 h-20 bg-slate-100 dark:bg-slate-800 rounded-3xl flex items-center justify-center mb-6">
            <BookOpen className="w-10 h-10 text-slate-400" />
          </div>
          <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">
            {tSubjects("emptyAcademicTitle")}
          </h3>
          <p className="text-slate-500 dark:text-slate-400 max-w-sm mb-8">
            {tSubjects("emptyAcademicDescription")}
          </p>
          <button
            onClick={() => router.push("/ai-assistant")}
            className="px-6 py-3 bg-linear-to-r from-cyan-600 to-blue-600 text-white rounded-xl font-bold shadow-lg shadow-cyan-500/20 hover:shadow-cyan-500/40 transition-all duration-300"
          >
            {tSubjects("studyWithZainCta")}
          </button>
        </div>
      )}
    </div>
  );
}
