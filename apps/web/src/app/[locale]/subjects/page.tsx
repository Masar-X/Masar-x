"use client";

import { useRouter } from "@/navigation";
import { useTranslations } from "next-intl";
import { SubjectsGrid } from "@/components/SubjectsGrid";
import { SubjectOverridesPanel } from "@/components/subjects/SubjectOverridesPanel";
import { useSubjects } from "@/hooks/useSubjects";
import { useSubjectOverrides } from "@/hooks/useSubjectOverrides";
import { useAuth } from "@/contexts/AuthContext";

function SubjectsPage() {
  const router = useRouter();
  const tSubjects = useTranslations("subjects");
  // Owner decision 2026-11-05: level selection lives in the profile, not on
  // this page (the spec 034 tab bar is gone). Board decision 2026-12-30:
  // guests see every published subject, so the catalog is read all-levels
  // (anonymous visitors keep only the show_on_home filter); level filtering
  // starts once a student level is known.
  const {
    subjects: catalog,
    loading,
    isError: catalogError,
  } = useSubjects({ allLevels: true });
  // #530: the grid shows the term's effective list — the cohort catalog minus
  // the subjects hidden this term, plus the ones added — and each cohort card
  // carries a "hide from this term" action with a way back in the panel.
  const {
    effectiveSubjects,
    bySubject,
    hideSubject,
    isSaving,
    loading: overridesLoading,
    isError: overridesError,
    refetch: refetchOverrides,
  } = useSubjectOverrides();
  const { user, isAdmin } = useAuth();

  // The derived list is a per-student answer: a guest has no cohort and no
  // overrides (the read is not even issued), and an admin manages the whole
  // catalog rather than their own cohort. Filtering the catalog by it in those
  // cases emptied the grid, so the catalog is the list whenever the derived
  // answer is not in hand — guest, admin, still loading, or failed.
  const useDerivedList =
    Boolean(user?.id) && !isAdmin && !overridesLoading && !overridesError;
  // A signed-in student whose personal list failed must know why the catalog
  // they are looking at is not their list: the fallback alone would quietly
  // show subjects they hid for the term.
  const derivedUnavailable =
    Boolean(user?.id) && !isAdmin && !overridesLoading && overridesError;
  const effectiveIds = new Set(effectiveSubjects.map((row) => row.subject_id));
  const visibleSubjects = useDerivedList
    ? catalog.filter((subject) => effectiveIds.has(subject.id))
    : catalog;

  const handleSubjectClick = (subjectName: string) => {
    // Navigate to subject page with encoded subject name
    router.push(`/subjects/${encodeURIComponent(subjectName)}`);
  };

  return (
    <div className="space-y-8 pt-4 lg:pt-0">
      <div className="text-center max-w-2xl mx-auto">
        {/* The app header is fixed below the lg breakpoint, and the shell's own
            offset ends flush with it, so the heading could sit half under the
            bar as soon as the page scrolled. The extra top padding and scroll
            margin keep it clear at every height. */}
        <h1 className="scroll-mt-24 text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white mb-4 tracking-tight">
          {tSubjects("title")}
        </h1>
        <p className="text-slate-600 dark:text-slate-400 text-lg">
          {tSubjects("description")}
        </p>
      </div>

      {derivedUnavailable ? (
        <div
          role="status"
          className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <p>{tSubjects("derivedUnavailable")}</p>
          <button
            type="button"
            onClick={() => void refetchOverrides()}
            className="mt-2 rounded-full bg-amber-900/10 px-3 py-1 text-xs font-black uppercase tracking-wide text-amber-900 outline-hidden hover:bg-amber-900/20 focus-visible:ring-2 focus-visible:ring-amber-700 dark:bg-amber-200/10 dark:text-amber-100 dark:hover:bg-amber-200/20"
          >
            {tSubjects("derivedRetry")}
          </button>
        </div>
      ) : null}

      <SubjectOverridesPanel />

      <div className="modern-card p-6 sm:p-8">
        <SubjectsGrid
          onSubjectClick={handleSubjectClick}
          // #574: the grid renders this page's read — always pass the list and
          // its state so the grid never starts a second read whose settled
          // empty result paints "No subjects" while this read is still pending
          // or after it failed.
          subjects={visibleSubjects}
          loading={loading}
          isError={catalogError}
          renderSubjectAction={(subject) => {
            if (!useDerivedList) return null;
            const override = bySubject.get(subject.id);
            if (override?.action === "hide") return null;
            return (
              <button
                type="button"
                onClick={() => hideSubject(subject.id)}
                disabled={isSaving}
                aria-label={tSubjects("overrides.hideSubject", {
                  name: subject.name,
                })}
                className="rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-black uppercase tracking-wide text-slate-600 shadow-sm outline-hidden hover:text-brand-blue focus-visible:ring-2 focus-visible:ring-brand-blue dark:bg-slate-900/90 dark:text-slate-300"
              >
                {tSubjects("overrides.hideAction")}
              </button>
            );
          }}
        />
      </div>
    </div>
  );
}

export default SubjectsPage;
