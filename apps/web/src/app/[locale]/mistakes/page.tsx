"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import {
  BookOpenCheck,
  Brain,
  CircleAlert,
  ClipboardCheck,
  Plus,
  RotateCcw,
  Search,
  User,
} from "lucide-react";

import { useAuth } from "@/contexts/AuthContext";
import { useMistakes } from "@/hooks/useMistakes";
import { confirmToast } from "@/lib/confirmToast";
import { AddMistakeModal } from "@/components/mistakes/AddMistakeModal";
import { MistakeCard } from "@/components/mistakes/MistakeCard";
import { MistakeExplainPanel } from "@/components/mistakes/MistakeExplainPanel";
import { MistakeQuizModal } from "@/components/mistakes/MistakeQuizModal";
import type { MistakeStatus, StudentMistake } from "@/lib/supabase/mistakes";

type StatusFilter = "all" | MistakeStatus;

export default function MistakesPage() {
  const t = useTranslations("mistakes");
  const commonT = useTranslations("common");
  const authT = useTranslations("auth");
  const router = useRouter();

  const { user, loading: authLoading } = useAuth();
  const {
    mistakes,
    loading,
    isError,
    addMistake,
    isAdding,
    setStatus,
    updateNote,
    deleteMistake,
    refresh,
  } = useMistakes();

  const [subjectFilter, setSubjectFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isQuizOpen, setIsQuizOpen] = useState(false);
  const [explainTarget, setExplainTarget] = useState<StudentMistake | null>(
    null,
  );

  const subjects = useMemo(
    () =>
      Array.from(
        new Set(
          mistakes
            .map((m) => m.subject)
            .filter((s): s is string => !!s && s.trim().length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [mistakes],
  );

  const stats = useMemo(
    () => ({
      total: mistakes.length,
      mastered: mistakes.filter((m) => m.status === "mastered").length,
      needsReview: mistakes.filter((m) => m.status === "needs_review").length,
    }),
    [mistakes],
  );

  const reviewPool = useMemo(
    () => mistakes.filter((m) => m.status === "needs_review"),
    [mistakes],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mistakes.filter((m) => {
      if (subjectFilter !== "all" && m.subject !== subjectFilter) return false;
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (q) {
        const haystack = [
          m.question_text,
          m.note,
          m.subject,
          m.quiz_title,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [mistakes, subjectFilter, statusFilter, search]);

  const handleToggleStatus = (mistake: StudentMistake) => {
    void setStatus(
      mistake.id,
      mistake.status === "mastered" ? "needs_review" : "mastered",
    );
  };

  const handleDelete = (mistake: StudentMistake) => {
    confirmToast(t("card.delete"), {
      confirmLabel: t("card.delete"),
      cancelLabel: commonT("cancel"),
    }).then((confirmed: boolean) => {
      if (confirmed) void deleteMistake(mistake.id);
    });
  };

  if (authLoading) {
    return (
      <div className="min-h-dvh-safe bg-white dark:bg-brand-navy flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-brand-blue/20 border-t-brand-blue rounded-full animate-spin" />
          <p className="text-slate-500 dark:text-slate-400 font-bold animate-pulse">
            {commonT("loading")}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-dvh-safe bg-gray-50 dark:bg-gray-900 flex items-center justify-center px-4">
        <div className="text-center">
          <User className="w-16 h-16 text-gray-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
            {t("mustLogin")}
          </h1>
          <p className="text-gray-600 dark:text-gray-300 mb-6">
            {t("loginPrompt")}
          </p>
          <button
            type="button"
            onClick={() => router.push("/login")}
            className="px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            {authT("signIn")}
          </button>
        </div>
      </div>
    );
  }

  const selectClass =
    "px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-brand-blue focus:border-transparent";

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-3xl font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <CircleAlert className="w-8 h-8 text-red-500" aria-hidden />
            {t("pageTitle")}
          </h1>
          <p className="text-gray-600 dark:text-gray-400 mt-1">
            {t("pageDescription")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIsQuizOpen(true)}
            disabled={reviewPool.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-violet-600 hover:bg-violet-700 disabled:bg-violet-300 dark:disabled:bg-violet-800 text-white rounded-xl font-bold text-sm transition-colors shadow-sm disabled:cursor-not-allowed"
          >
            <ClipboardCheck className="w-4 h-4" aria-hidden />
            {t("quiz.button")}
          </button>
          <button
            type="button"
            onClick={() => setIsAddOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-brand-blue hover:bg-blue-600 text-white rounded-xl font-bold text-sm transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4" aria-hidden />
            {t("addButton")}
          </button>
        </div>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-blue/10 text-brand-blue dark:text-cyan-400 flex items-center justify-center">
            <Brain className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-gray-900 dark:text-white leading-none">
              {stats.total}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t("stats.total")}
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <RotateCcw className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-gray-900 dark:text-white leading-none">
              {stats.needsReview}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t("stats.needsReview")}
            </div>
          </div>
        </div>
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 px-4 py-3 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
            <BookOpenCheck className="w-5 h-5" aria-hidden />
          </div>
          <div>
            <div className="text-2xl font-extrabold text-gray-900 dark:text-white leading-none">
              {stats.mastered}
            </div>
            <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
              {t("stats.mastered")}
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-2 mb-5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-gray-400 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("filters.searchPlaceholder")}
            className="w-full ps-9 pe-3 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-blue focus:border-transparent"
          />
        </div>
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className={selectClass}
          aria-label={t("filters.subjectAll")}
        >
          <option value="all">{t("filters.subjectAll")}</option>
          {subjects.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          className={selectClass}
          aria-label={t("filters.statusAll")}
        >
          <option value="all">{t("filters.statusAll")}</option>
          <option value="needs_review">{t("filters.statusNeedsReview")}</option>
          <option value="mastered">{t("filters.statusMastered")}</option>
        </select>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center p-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-brand-blue" />
        </div>
      ) : isError ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 p-6 text-center text-gray-600 dark:text-gray-300">
          {t("toasts.addError")}
        </div>
      ) : mistakes.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-dashed border-gray-300 dark:border-gray-600 p-10 text-center">
          <CircleAlert className="w-14 h-14 text-gray-300 dark:text-gray-600 mx-auto mb-4" />
          <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
            {t("empty.title")}
          </h2>
          <p className="text-gray-600 dark:text-gray-400 mb-6 max-w-md mx-auto">
            {t("empty.description")}
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => router.push("/quizzes")}
              className="px-5 py-2.5 bg-brand-blue hover:bg-blue-600 text-white rounded-xl font-bold text-sm transition-colors"
            >
              {t("empty.goToQuizzes")}
            </button>
            <button
              type="button"
              onClick={() => setIsAddOpen(true)}
              className="px-5 py-2.5 bg-gray-100 dark:bg-gray-700 hover:bg-gray-200 dark:hover:bg-gray-600 text-gray-800 dark:text-gray-100 rounded-xl font-bold text-sm transition-colors"
            >
              {t("empty.addFirst")}
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white dark:bg-gray-800 rounded-xl border border-gray-100 dark:border-gray-700 p-8 text-center text-gray-600 dark:text-gray-400">
          {t("noResults")}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((mistake) => (
            <MistakeCard
              key={mistake.id}
              mistake={mistake}
              onToggleStatus={handleToggleStatus}
              onSaveNote={updateNote}
              onDelete={handleDelete}
              onExplain={setExplainTarget}
            />
          ))}
        </div>
      )}

      <AddMistakeModal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        isSubmitting={isAdding}
        onSubmit={async (input) => {
          await addMistake(input);
        }}
      />

      <MistakeQuizModal
        isOpen={isQuizOpen}
        onClose={() => setIsQuizOpen(false)}
        pool={reviewPool}
        defaultSubject={subjectFilter !== "all" ? subjectFilter : null}
        onChanged={refresh}
      />

      <MistakeExplainPanel
        mistake={explainTarget}
        onClose={() => setExplainTarget(null)}
      />
    </div>
  );
}

