"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { Plus, RotateCcw, X } from "lucide-react";
import { useSubjects, type Subject } from "@/hooks/useSubjects";
import { useUserAcademic } from "@/hooks/useUserAcademic";
import { useSubjectOverrides } from "@/hooks/useSubjectOverrides";
import type { SubjectOverrideTag } from "@/lib/supabase/subject-overrides";

const TAGS: SubjectOverrideTag[] = ["summer", "elective", "retake"];

/**
 * #530 — the face of the term-scoped subject model.
 *
 * On the subjects page a student can add a subject the catalog has for their
 * level, tag it as a summer course, an elective or a retake, and hide a default
 * subject for this term — with a way back for both. Every state is stated:
 * loading, empty catalog, no results for the filter, and a failed read.
 *
 * The catalog comes from the existing `useSubjects` query and its cache, so the
 * level filtering and the cache key are the same ones the grid already uses.
 * (The catalog has no department column, so level plus semester is the whole
 * filter the data supports; the brief's "level and department" narrows to that.)
 */
export function SubjectOverridesPanel() {
  const t = useTranslations("subjects.overrides");
  const locale = useLocale();
  const { userLevel } = useUserAcademic();
  // The all-levels catalog is the one the grid already caches; the picker
  // narrows it to the student's level, which is the whole filter the catalog
  // supports (subjects carry no department column).
  const { subjects: catalog, loading: catalogLoading } = useSubjects({
    allLevels: true,
  });
  const {
    added,
    hidden,
    bySubject,
    effectiveSubjects,
    addSubject,
    undo,
    isSaving,
    isError,
  } = useSubjectOverrides();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tag, setTag] = useState<SubjectOverrideTag>("elective");
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  // Which edges of the scrolling results area are hiding content: the list
  // fades out at those edges instead of slicing a row against the section
  // below it.
  const [scrollEdges, setScrollEdges] = useState({ top: false, bottom: false });

  // The dialog is a real modal: it renders into <body> (a portal) so no
  // ancestor's containing block or stacking context can clip it or paint page
  // content over it, the body behind it does not scroll, and Escape closes it.
  useEffect(() => {
    if (!dialogOpen) return;
    const previousBodyOverflow = document.body.style.overflow;
    const previousHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    searchRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDialogOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousBodyOverflow;
      document.documentElement.style.overflow = previousHtmlOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [dialogOpen]);

  useEffect(() => {
    if (!dialogOpen) return;
    const el = resultsRef.current;
    const update = () => {
      if (!el) return;
      setScrollEdges({
        top: el.scrollTop > 4,
        bottom: el.scrollTop + el.clientHeight < el.scrollHeight - 4,
      });
    };
    update();
    el?.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      el?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [dialogOpen, query, catalogLoading]);

  const displayName = (subject: Subject) =>
    locale === "en" && subject.name_en ? subject.name_en : subject.name;

  const nameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of effectiveSubjects) {
      map.set(row.subject_id, locale === "en" && row.name_en ? row.name_en : row.name);
    }
    for (const subject of catalog) {
      if (!map.has(subject.id)) map.set(subject.id, displayName(subject));
    }
    return map;
    // displayName is derived from locale only; the maps rebuild with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveSubjects, catalog, locale]);

  const hiddenSubjects = hidden.map((row) => ({
    row,
    name: nameById.get(row.subject_id) ?? t("unknownSubject"),
  }));

  const addedSubjects = added.map((row) => ({
    row,
    name: nameById.get(row.subject_id) ?? t("unknownSubject"),
  }));

  const candidates = useMemo(() => {
    const term = new Set(effectiveSubjects.map((row) => row.subject_id));
    const needle = query.trim().toLowerCase();
    return catalog
      .filter((subject) => !term.has(subject.id))
      .filter(
        (subject) => subject.level === null || subject.level === userLevel,
      )
      .filter((subject) => {
        if (!needle) return true;
        const name = subject.name.toLowerCase();
        const nameEn = (subject.name_en ?? "").toLowerCase();
        return name.includes(needle) || nameEn.includes(needle);
      });
  }, [catalog, effectiveSubjects, query, userLevel]);

  const closeDialog = () => {
    setDialogOpen(false);
    setQuery("");
    setSelectedId(null);
    setTag("elective");
  };

  const submit = async () => {
    if (!selectedId) return;
    await addSubject(selectedId, tag);
    closeDialog();
  };

  return (
    <section
      aria-labelledby="subjects-overrides-heading"
      className="modern-card p-6 sm:p-8 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2
            id="subjects-overrides-heading"
            className="text-lg font-black text-slate-900 dark:text-white"
          >
            {t("heading")}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {t("description")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDialogOpen(true)}
          aria-label={t("addAction")}
          className="inline-flex items-center gap-2 rounded-2xl bg-brand-blue px-4 py-2.5 text-sm font-bold text-white outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addAction")}
        </button>
      </div>

      {isError ? (
        <p role="status" className="text-sm font-bold text-rose-600 dark:text-rose-400">
          {t("error")}
        </p>
      ) : null}

      {addedSubjects.length > 0 ? (
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
            {t("addedHeading")}
          </h3>
          <ul className="mt-3 flex flex-wrap gap-2">
            {addedSubjects.map(({ row, name }) => (
              <li
                key={row.id}
                className="inline-flex items-center gap-2 rounded-full border border-brand-blue/30 bg-brand-blue/5 px-3 py-1.5 text-sm font-bold text-slate-800 dark:text-slate-100"
              >
                <span>{name}</span>
                {row.tag ? (
                  <span className="rounded-full bg-brand-blue px-2 py-0.5 text-[11px] font-black uppercase tracking-wide text-white">
                    {t(`tags.${row.tag}`)}
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => undo("add", row.subject_id)}
                  disabled={isSaving}
                  aria-label={t("removeAdded", { name })}
                  className="rounded-full p-1 outline-hidden hover:bg-brand-blue/10 focus-visible:ring-2 focus-visible:ring-brand-blue"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {hiddenSubjects.length > 0 ? (
        <div>
          <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
            {t("hiddenHeading")}
          </h3>
          <ul className="mt-3 space-y-2">
            {hiddenSubjects.map(({ row, name }) => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 dark:border-white/10 dark:text-slate-200"
              >
                <span>{name}</span>
                <button
                  type="button"
                  onClick={() => undo("hide", row.subject_id)}
                  disabled={isSaving}
                  aria-label={t("restoreHidden", { name })}
                  className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-black uppercase tracking-wide text-brand-blue outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  {t("restoreAction")}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {dialogOpen && typeof document !== "undefined"
        ? createPortal(
        <div
          role="presentation"
          onClick={closeDialog}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4 sm:p-6"
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-subject-title"
            onClick={(event) => event.stopPropagation()}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-3xl bg-white shadow-2xl dark:bg-slate-900"
          >
            <div className="shrink-0 px-6 pt-6">
              <h3
                id="add-subject-title"
                className="text-lg font-black text-slate-900 dark:text-white"
              >
                {t("dialog.title")}
              </h3>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                {t("dialog.description")}
              </p>

              <label
                htmlFor="add-subject-search"
                className="mt-4 block text-xs font-black uppercase tracking-[0.2em] text-slate-400"
              >
                {t("dialog.searchLabel")}
              </label>
              <input
                id="add-subject-search"
                ref={searchRef}
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("dialog.searchPlaceholder")}
                className="mt-2 w-full rounded-2xl border border-slate-200 px-3 py-2 text-sm outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue dark:border-white/10 dark:bg-slate-800"
              />
            </div>

            {/* The body scrolls on its own; the results are a list, and the
                message states are plain text so none of them reads as a
                second text input. */}
            <div
              ref={resultsRef}
              className="min-h-0 flex-1 overflow-y-auto px-6 py-4"
              style={{
                maskImage: `linear-gradient(to bottom, ${
                  scrollEdges.top ? "transparent 0, black 16px" : "black 0"
                }, ${scrollEdges.bottom ? "black calc(100% - 16px), transparent 100%" : "black 100%"})`,
                WebkitMaskImage: `linear-gradient(to bottom, ${
                  scrollEdges.top ? "transparent 0, black 16px" : "black 0"
                }, ${scrollEdges.bottom ? "black calc(100% - 16px), transparent 100%" : "black 100%"})`,
              }}
            >
              {catalogLoading ? (
                <p role="status" className="p-4 text-sm text-slate-500">
                  {t("dialog.loading")}
                </p>
              ) : catalog.length === 0 ? (
                <p role="status" className="p-4 text-sm text-slate-500">
                  {t("dialog.emptyCatalog")}
                </p>
              ) : candidates.length === 0 ? (
                <p role="status" className="p-4 text-sm text-slate-500">
                  {t("dialog.noResults")}
                </p>
              ) : (
                <ul role="listbox" aria-label={t("dialog.listLabel")} className="divide-y divide-slate-100 dark:divide-white/5">
                  {candidates.map((subject) => {
                    const selected = subject.id === selectedId;
                    return (
                      <li key={subject.id}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={selected}
                          onClick={() => setSelectedId(subject.id)}
                          className={`w-full px-4 py-3 text-start text-sm font-bold outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue ${
                            selected
                              ? "bg-brand-blue/10 text-brand-blue"
                              : "text-slate-700 dark:text-slate-200"
                          }`}
                        >
                          {displayName(subject)}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="shrink-0 border-t border-slate-200 px-6 pb-4 pt-4 dark:border-white/10">
              <fieldset>
                <legend className="text-xs font-black uppercase tracking-[0.2em] text-slate-400">
                  {t("dialog.tagLabel")}
                </legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TAGS.map((value) => (
                    <label
                      key={value}
                      className="inline-flex items-center gap-2 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-bold text-slate-700 dark:border-white/10 dark:text-slate-200"
                    >
                      <input
                        type="radio"
                        name="subject-override-tag"
                        value={value}
                        checked={tag === value}
                        onChange={() => setTag(value)}
                        className="outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue"
                      />
                      {t(`tags.${value}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="flex shrink-0 flex-wrap justify-end gap-3 border-t border-slate-200 px-6 py-4 dark:border-white/10">
              <button
                type="button"
                onClick={closeDialog}
                className="rounded-2xl border border-slate-200 px-4 py-2.5 text-sm font-bold text-slate-700 outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue dark:border-white/10 dark:text-slate-200"
              >
                {t("dialog.cancel")}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={!selectedId || isSaving}
                className="rounded-2xl bg-brand-blue px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50 outline-hidden focus-visible:ring-2 focus-visible:ring-brand-blue"
              >
                {t("dialog.confirm")}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )
        : null}

      {bySubject.size === 0 && !catalogLoading && !isError ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {t("noOverrides")}
        </p>
      ) : null}
    </section>
  );
}
