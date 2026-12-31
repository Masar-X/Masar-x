"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { formatDate } from "masarx-shared/format";
import {
  BookOpen,
  Brain,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Sparkles,
  StickyNote,
  Trash2,
} from "lucide-react";

import MathDisplay from "@/components/MathDisplay";
import type { StudentMistake } from "@/lib/supabase/mistakes";

interface MistakeCardProps {
  mistake: StudentMistake;
  onToggleStatus: (mistake: StudentMistake) => void;
  onSaveNote: (id: string, note: string | null) => Promise<void>;
  onDelete: (mistake: StudentMistake) => void;
  onExplain?: (mistake: StudentMistake) => void;
}

export function MistakeCard({
  mistake,
  onToggleStatus,
  onSaveNote,
  onDelete,
  onExplain,
}: MistakeCardProps) {
  const t = useTranslations("mistakes.card");
  const commonT = useTranslations("common");
  const locale = useLocale();
  const dateLocale = locale === "en" || locale === "ar" ? locale : "ar";

  const mastered = mistake.status === "mastered";
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(mistake.note ?? "");
  const [isSavingNote, setIsSavingNote] = useState(false);

  const handleSaveNote = async () => {
    setIsSavingNote(true);
    try {
      await onSaveNote(mistake.id, noteDraft);
      setIsEditingNote(false);
    } finally {
      setIsSavingNote(false);
    }
  };

  return (
    <article
      className={`bg-white dark:bg-gray-800 rounded-xl shadow-xs border overflow-hidden transition-opacity ${
        mastered
          ? "border-emerald-200 dark:border-emerald-900/60 opacity-90"
          : "border-gray-100 dark:border-gray-700"
      }`}
    >
      <div className="p-4 sm:p-5">
        {/* Header: badges + date */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${
              mastered
                ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800"
                : "bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800"
            }`}
          >
            {mastered ? (
              <CheckCircle2 className="w-3 h-3" aria-hidden />
            ) : (
              <RotateCcw className="w-3 h-3" aria-hidden />
            )}
            {mastered ? t("masteredBadge") : t("needsReviewBadge")}
          </span>

          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
            {mistake.source === "quiz" ? (
              <Brain className="w-3 h-3" aria-hidden />
            ) : (
              <BookOpen className="w-3 h-3" aria-hidden />
            )}
            {mistake.source === "quiz" ? t("quizSource") : t("manualSource")}
          </span>

          {mistake.subject && (
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-blue/10 text-brand-blue dark:text-cyan-400 border border-brand-blue/20">
              {mistake.subject}
            </span>
          )}

          <span className="ms-auto text-xs text-gray-500 dark:text-gray-400">
            {formatDate(mistake.created_at, {
              locale: dateLocale,
              withTime: true,
            })}
          </span>
        </div>

        {/* Question */}
        <div className="text-base font-semibold text-gray-900 dark:text-white leading-relaxed">
          <MathDisplay latex={mistake.question_text} />
        </div>

        {mistake.quiz_title && (
          <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            {mistake.quiz_title}
          </div>
        )}

        {/* Answers */}
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {mistake.wrong_answer && (
            <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 px-3 py-2">
              <div className="text-[11px] font-bold text-red-600 dark:text-red-400 mb-0.5">
                {t("wrongAnswer")}
              </div>
              <div className="text-sm text-red-800 dark:text-red-200">
                <MathDisplay latex={mistake.wrong_answer} />
              </div>
            </div>
          )}
          {mistake.correct_answer && (
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 px-3 py-2">
              <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-0.5">
                {t("correctAnswer")}
              </div>
              <div className="text-sm text-emerald-800 dark:text-emerald-200">
                <MathDisplay latex={mistake.correct_answer} />
              </div>
            </div>
          )}
        </div>

        {/* Explanation */}
        {mistake.explanation && (
          <div className="mt-3 rounded-lg bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700 px-3 py-2">
            <div className="text-[11px] font-bold text-slate-500 dark:text-slate-400 mb-0.5">
              {t("explanation")}
            </div>
            <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
              {mistake.explanation}
            </div>
          </div>
        )}

        {/* Note */}
        <div className="mt-3">
          {isEditingNote ? (
            <div className="space-y-2">
              <textarea
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                rows={2}
                autoFocus
                placeholder={t("addNote")}
                className="w-full px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-blue focus:border-transparent"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleSaveNote}
                  disabled={isSavingNote}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-brand-blue text-white hover:bg-blue-600 disabled:opacity-60 transition-colors"
                >
                  {isSavingNote ? commonT("loading") : t("saveNote")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsEditingNote(false);
                    setNoteDraft(mistake.note ?? "");
                  }}
                  className="px-3 py-1.5 text-xs font-bold rounded-lg bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200 hover:bg-gray-300 dark:hover:bg-gray-500 transition-colors"
                >
                  {commonT("cancel")}
                </button>
              </div>
            </div>
          ) : mistake.note ? (
            <button
              type="button"
              onClick={() => setIsEditingNote(true)}
              className="w-full text-start rounded-lg bg-amber-50/70 dark:bg-amber-900/10 border border-amber-200/70 dark:border-amber-900/40 px-3 py-2 hover:bg-amber-50 dark:hover:bg-amber-900/20 transition-colors"
            >
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-400 mb-0.5">
                <StickyNote className="w-3 h-3" aria-hidden />
                {t("note")}
                <Pencil className="w-3 h-3 ms-auto opacity-60" aria-hidden />
              </div>
              <div className="text-sm text-amber-900 dark:text-amber-100 whitespace-pre-wrap">
                {mistake.note}
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditingNote(true)}
              className="w-full text-start rounded-lg border border-dashed border-gray-300 dark:border-gray-600 px-3 py-2 text-sm text-gray-500 dark:text-gray-400 hover:border-brand-blue/50 hover:text-brand-blue dark:hover:text-cyan-400 transition-colors"
            >
              + {t("addNote")}
            </button>
          )}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 px-4 sm:px-5 py-3 border-t border-gray-100 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30">
        <button
          type="button"
          onClick={() => onToggleStatus(mistake)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
            mastered
              ? "bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 hover:bg-amber-200 dark:hover:bg-amber-900/50"
              : "bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-200 dark:hover:bg-emerald-900/50"
          }`}
        >
          {mastered ? (
            <RotateCcw className="w-3.5 h-3.5" aria-hidden />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
          )}
          {mastered ? t("backToReview") : t("markMastered")}
        </button>

        {onExplain && (
          <button
            type="button"
            onClick={() => onExplain(mistake)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 hover:bg-violet-200 dark:hover:bg-violet-900/50 transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden />
            {t("explainWithZane")}
          </button>
        )}

        <button
          type="button"
          onClick={() => onDelete(mistake)}
          aria-label={t("delete")}
          className="ms-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden />
          {t("delete")}
        </button>
      </div>
    </article>
  );
}
