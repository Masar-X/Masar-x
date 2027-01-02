"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  CheckCircle2,
  CircleAlert,
  PartyPopper,
  Sparkles,
  X,
} from "lucide-react";

import MathDisplay from "@/components/MathDisplay";
import { MistakeExplainPanel } from "@/components/mistakes/MistakeExplainPanel";
import { logger } from "@/lib/logger";
import { mistakeService, type StudentMistake } from "@/lib/supabase/mistakes";

/**
 * "اختبرني في أخطائي" — focused review session over the student's
 * needs_review mistakes. MCQ when the row carries question_options,
 * self-check reveal otherwise. Two consecutive correct answers promote a
 * mistake to 'mastered' (see mistakeService.recordReviewResult).
 */

type Step = "setup" | "play" | "done";
type CountChoice = 5 | 10 | "all";

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

const hasOptions = (m: StudentMistake) =>
  Array.isArray(m.question_options) && m.question_options.length > 0;

const shuffle = <T,>(arr: T[]): T[] => {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

interface MistakeQuizModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** needs_review mistakes the session can draw from. */
  pool: StudentMistake[];
  /** Preselected subject scope (the page's active subject filter). */
  defaultSubject?: string | null;
  /** Called after each recorded answer so the bank list stays fresh. */
  onChanged: () => void;
}

export function MistakeQuizModal({
  isOpen,
  onClose,
  pool,
  defaultSubject = null,
  onChanged,
}: MistakeQuizModalProps) {
  const t = useTranslations("mistakes.quiz");
  const commonT = useTranslations("common");

  const [step, setStep] = useState<Step>("setup");
  const [subject, setSubject] = useState<string>("all");
  const [count, setCount] = useState<CountChoice>(10);
  const [deck, setDeck] = useState<StudentMistake[]>([]);
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [selfResult, setSelfResult] = useState<"right" | "wrong" | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [wrongCount, setWrongCount] = useState(0);
  const [masteredCount, setMasteredCount] = useState(0);
  const [recording, setRecording] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [explainTarget, setExplainTarget] = useState<StudentMistake | null>(
    null,
  );
  const sessionIdRef = useRef(0);

  const subjects = useMemo(
    () =>
      Array.from(
        new Set(
          pool
            .map((m) => m.subject)
            .filter((s): s is string => !!s && s.trim().length > 0),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [pool],
  );

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !explainTarget) onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose, explainTarget]);

  // Reset to a fresh setup every time the modal opens, and invalidate any
  // in-flight write whenever the modal opens or closes.
  useEffect(() => {
    sessionIdRef.current += 1;
    if (!isOpen) return;
    setStep("setup");
    setSubject(defaultSubject ?? "all");
    setCount(10);
    setDeck([]);
    setIndex(0);
    setSelected(null);
    setRevealed(false);
    setSelfResult(null);
    setCorrectCount(0);
    setWrongCount(0);
    setMasteredCount(0);
    setRecording(false);
    setSaveError(null);
    setExplainTarget(null);
  }, [isOpen, defaultSubject]);

  if (!isOpen) return null;

  const current = deck[index] ?? null;
  const isLast = index >= deck.length - 1;
  const mcq = current ? hasOptions(current) : false;

  const answered = mcq ? selected !== null : selfResult !== null;
  const lastCorrect =
    mcq && selected !== null && current
      ? current.correct_answer != null &&
        norm(selected) === norm(current.correct_answer)
      : selfResult === "right";

  const startSession = () => {
    const scoped = pool.filter(
      (m) => subject === "all" || m.subject === subject,
    );
    const session = shuffle(scoped).slice(
      0,
      count === "all" ? scoped.length : count,
    );
    if (session.length === 0) return;
    sessionIdRef.current += 1;
    setDeck(session);
    setIndex(0);
    setSelected(null);
    setRevealed(false);
    setSelfResult(null);
    setCorrectCount(0);
    setWrongCount(0);
    setMasteredCount(0);
    setRecording(false);
    setSaveError(null);
    setStep("play");
  };

  const recordAnswer = async (
    correct: boolean,
    onCommitted: () => void,
  ) => {
    if (!current || recording) return;
    const activeSession = sessionIdRef.current;
    setRecording(true);
    setSaveError(null);
    try {
      const { mastered } = await mistakeService.recordReviewResult(
        current.id,
        correct,
      );
      if (sessionIdRef.current !== activeSession) return;
      onCommitted();
      if (correct) setCorrectCount((c) => c + 1);
      else setWrongCount((c) => c + 1);
      if (mastered) {
        setMasteredCount((c) => c + 1);
        toast.success(
          t("masteredToast", {
            question: current.question_text.slice(0, 60),
          }),
        );
      }
      onChanged();
    } catch (error) {
      logger.warn("Failed to record review result", {
        error: error instanceof Error ? error.message : String(error),
      });
      if (sessionIdRef.current !== activeSession) return;
      const message = t("saveError");
      setSaveError(message);
      toast.error(message);
    } finally {
      if (sessionIdRef.current === activeSession) {
        setRecording(false);
      }
    }
  };

  const handleMcqSelect = (option: string) => {
    if (!current || answered || recording) return;
    const correct =
      current.correct_answer != null &&
      norm(option) === norm(current.correct_answer);
    void recordAnswer(correct, () => setSelected(option));
  };

  const handleSelfCheck = (result: "right" | "wrong") => {
    if (!current || !revealed || answered || recording) return;
    void recordAnswer(result === "right", () => setSelfResult(result));
  };

  const goNext = () => {
    setSaveError(null);
    if (isLast) {
      setStep("done");
    } else {
      setIndex((i) => i + 1);
      setSelected(null);
      setRevealed(false);
      setSelfResult(null);
    }
  };

  const selectClass =
    "px-3 py-2 text-sm font-medium rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-700 dark:text-gray-200 focus:ring-2 focus:ring-brand-blue focus:border-transparent";

  const scopedCount =
    subject === "all"
      ? pool.length
      : pool.filter((m) => m.subject === subject).length;

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      onClick={(e) => {
        if (e.target === e.currentTarget && !explainTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 dark:border-gray-700">
          <h2 className="text-lg font-extrabold text-gray-900 dark:text-white flex items-center gap-2">
            <CircleAlert className="w-5 h-5 text-red-500" aria-hidden />
            {t("title")}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={commonT("cancel")}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Progress */}
        {step === "play" && (
          <div className="px-5 pt-4">
            <div className="flex items-center justify-between text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5">
              <span>
                {t("questionOf", {
                  current: index + 1,
                  total: deck.length,
                })}
              </span>
              <span className="text-emerald-600 dark:text-emerald-400">
                {t("streakCorrect", { count: correctCount })}
              </span>
            </div>
            <div className="h-2 rounded-full bg-gray-200 dark:bg-gray-700 overflow-hidden">
              <div
                className="h-full bg-brand-blue transition-all duration-300"
                style={{
                  width: `${((index + (answered ? 1 : 0)) / deck.length) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {/* ---------- SETUP ---------- */}
          {step === "setup" && (
            <div className="space-y-4">
              {pool.length === 0 ? (
                <p className="text-sm text-gray-600 dark:text-gray-300 text-center py-6">
                  {t("emptyPool")}
                </p>
              ) : (
                <>
                  <p className="text-sm text-gray-600 dark:text-gray-300">
                    {t("setupHint", { count: pool.length })}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {t("scopeLabel")}
                      </label>
                      <select
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className={selectClass}
                      >
                        <option value="all">{t("scopeAll")}</option>
                        {subjects.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                        {t("countLabel")}
                      </label>
                      <select
                        value={String(count)}
                        onChange={(e) =>
                          setCount(
                            e.target.value === "all"
                              ? "all"
                              : (Number(e.target.value) as CountChoice),
                          )
                        }
                        className={selectClass}
                      >
                        <option value="5">5</option>
                        <option value="10">10</option>
                        <option value="all">{t("countAll")}</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={startSession}
                    disabled={scopedCount === 0}
                    className="w-full px-6 py-3 bg-brand-blue hover:bg-blue-600 disabled:bg-blue-300 dark:disabled:bg-blue-800 text-white rounded-xl font-bold transition-colors disabled:cursor-not-allowed"
                  >
                    {t("start")}
                  </button>
                </>
              )}
            </div>
          )}

          {/* ---------- PLAY ---------- */}
          {step === "play" && current && (
            <div className="space-y-4">
              <div className="text-base font-semibold text-gray-900 dark:text-white leading-relaxed">
                <MathDisplay latex={current.question_text} />
              </div>
              {current.subject && (
                <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-blue/10 text-brand-blue dark:text-cyan-400 border border-brand-blue/20">
                  {current.subject}
                </span>
              )}

              {saveError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 px-3 py-2 text-xs font-semibold text-red-700 dark:text-red-300"
                >
                  <CircleAlert className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{saveError}</span>
                </div>
              )}

              {/* MCQ */}
              {mcq && (
                <div className="space-y-2">
                  {(current.question_options ?? []).map((option, i) => {
                    const isCorrectOption =
                      current.correct_answer != null &&
                      norm(option) === norm(current.correct_answer);
                    const isSelected = selected === option;
                    let cls =
                      "w-full text-start px-4 py-3 rounded-xl border text-sm font-medium transition-colors ";
                    if (!answered) {
                      cls +=
                        "border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700/50 text-gray-800 dark:text-gray-100 hover:border-brand-blue/60 hover:bg-brand-blue/5";
                    } else if (isCorrectOption) {
                      cls +=
                        "border-emerald-400 bg-emerald-50 dark:bg-emerald-900/20 text-emerald-800 dark:text-emerald-200";
                    } else if (isSelected) {
                      cls +=
                        "border-red-400 bg-red-50 dark:bg-red-900/20 text-red-800 dark:text-red-200";
                    } else {
                      cls +=
                        "border-gray-200 dark:border-gray-700 text-gray-400 dark:text-gray-500";
                    }
                    return (
                      <button
                        key={i}
                        type="button"
                        disabled={answered || recording}
                        onClick={() => handleMcqSelect(option)}
                        className={cls}
                      >
                        <MathDisplay latex={option} />
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Self-check */}
              {!mcq && (
                <div className="space-y-3">
                  {!revealed ? (
                    <button
                      type="button"
                      onClick={() => setRevealed(true)}
                      className="w-full px-4 py-3 rounded-xl border border-dashed border-brand-blue/50 text-brand-blue dark:text-cyan-400 font-bold text-sm hover:bg-brand-blue/5 transition-colors"
                    >
                      {t("revealAnswer")}
                    </button>
                  ) : (
                    <>
                      {current.correct_answer && (
                        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 px-3 py-2">
                          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-0.5">
                            {t("correctAnswerLabel")}
                          </div>
                          <div className="text-sm text-emerald-800 dark:text-emerald-200">
                            <MathDisplay latex={current.correct_answer} />
                          </div>
                        </div>
                      )}
                      {current.explanation && (
                        <div className="rounded-lg bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700 px-3 py-2">
                          <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                            {current.explanation}
                          </div>
                        </div>
                      )}
                      {!answered && (
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={recording}
                            onClick={() => handleSelfCheck("right")}
                            className="px-4 py-2.5 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 font-bold text-sm hover:bg-emerald-200 dark:hover:bg-emerald-900/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                          >
                            {t("gotItRight")}
                          </button>
                          <button
                            type="button"
                            disabled={recording}
                            onClick={() => handleSelfCheck("wrong")}
                            className="px-4 py-2.5 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300 font-bold text-sm hover:bg-red-200 dark:hover:bg-red-900/50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                          >
                            {t("stillWrong")}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* Feedback + actions */}
              {answered && (
                <div className="space-y-3 pt-1">
                  <div
                    className={`flex items-center gap-2 text-sm font-bold ${
                      lastCorrect
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {lastCorrect ? (
                      <CheckCircle2 className="w-4 h-4" aria-hidden />
                    ) : (
                      <CircleAlert className="w-4 h-4" aria-hidden />
                    )}
                    {lastCorrect ? t("correctFeedback") : t("wrongFeedback")}
                  </div>

                  {mcq && !lastCorrect && current.correct_answer && (
                    <div className="rounded-lg bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 px-3 py-2">
                      <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mb-0.5">
                        {t("correctAnswerLabel")}
                      </div>
                      <div className="text-sm text-emerald-800 dark:text-emerald-200">
                        <MathDisplay latex={current.correct_answer} />
                      </div>
                    </div>
                  )}
                  {mcq && current.explanation && (
                    <div className="rounded-lg bg-slate-50 dark:bg-slate-700/40 border border-slate-200 dark:border-slate-700 px-3 py-2">
                      <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap">
                        {current.explanation}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setExplainTarget(current)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-violet-100 dark:bg-violet-900/30 text-violet-700 dark:text-violet-300 hover:bg-violet-200 dark:hover:bg-violet-900/50 transition-colors"
                    >
                      <Sparkles className="w-3.5 h-3.5" aria-hidden />
                      {t("explainWithZane")}
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      className="ms-auto px-5 py-2 bg-brand-blue hover:bg-blue-600 text-white rounded-lg text-sm font-bold transition-colors"
                    >
                      {isLast ? t("finish") : t("next")}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ---------- DONE ---------- */}
          {step === "done" && (
            <div className="text-center py-6 space-y-4">
              <PartyPopper className="w-12 h-12 text-brand-blue mx-auto" aria-hidden />
              <h3 className="text-xl font-extrabold text-gray-900 dark:text-white">
                {t("resultsTitle")}
              </h3>
              <div className="grid grid-cols-3 gap-3 max-w-md mx-auto">
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-900/50 px-3 py-3">
                  <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400">
                    {correctCount}
                  </div>
                  <div className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    {t("resultsCorrect")}
                  </div>
                </div>
                <div className="rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-900/50 px-3 py-3">
                  <div className="text-2xl font-extrabold text-red-600 dark:text-red-400">
                    {wrongCount}
                  </div>
                  <div className="text-[11px] font-bold text-red-700 dark:text-red-300">
                    {t("resultsWrong")}
                  </div>
                </div>
                <div className="rounded-xl bg-violet-50 dark:bg-violet-900/20 border border-violet-200 dark:border-violet-900/50 px-3 py-3">
                  <div className="text-2xl font-extrabold text-violet-600 dark:text-violet-400">
                    {masteredCount}
                  </div>
                  <div className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                    {t("resultsMastered")}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2.5 bg-brand-blue hover:bg-blue-600 text-white rounded-xl font-bold text-sm transition-colors"
              >
                {t("backToBank")}
              </button>
            </div>
          )}
        </div>
      </div>

      <MistakeExplainPanel
        mistake={explainTarget}
        onClose={() => setExplainTarget(null)}
      />
    </div>
  );
}
