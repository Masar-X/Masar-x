"use client";

import { type FormEvent, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { CircleAlert, X } from "lucide-react";

import type { NewManualMistake } from "@/lib/supabase/mistakes";

interface AddMistakeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (input: NewManualMistake) => Promise<void>;
  isSubmitting?: boolean;
}

const inputClass =
  "w-full px-4 py-3 border border-gray-300 dark:border-gray-600 rounded-lg bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:ring-2 focus:ring-brand-blue focus:border-transparent";

export function AddMistakeModal({
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}: AddMistakeModalProps) {
  const t = useTranslations("mistakes.modal");
  const commonT = useTranslations("common");

  const [subject, setSubject] = useState("");
  const [questionText, setQuestionText] = useState("");
  const [wrongAnswer, setWrongAnswer] = useState("");
  const [correctAnswer, setCorrectAnswer] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!questionText.trim() || isSubmitting) return;

    await onSubmit({
      subject: subject.trim() || null,
      question_text: questionText,
      wrong_answer: wrongAnswer.trim() || null,
      correct_answer: correctAnswer.trim() || null,
      note: note.trim() || null,
    });

    setSubject("");
    setQuestionText("");
    setWrongAnswer("");
    setCorrectAnswer("");
    setNote("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50"
      role="dialog"
      aria-modal="true"
      aria-label={t("title")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-gray-800 rounded-xl shadow-xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-2xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <CircleAlert className="w-6 h-6 text-red-500" />
              {t("title")}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={commonT("cancel")}
              className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t("subjectLabel")}
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className={inputClass}
                placeholder={t("subjectPlaceholder")}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t("questionLabel")}
              </label>
              <textarea
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                rows={3}
                required
                className={inputClass}
                placeholder={t("questionPlaceholder")}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("myWrongAnswerLabel")}
                </label>
                <input
                  type="text"
                  value={wrongAnswer}
                  onChange={(e) => setWrongAnswer(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  {t("correctAnswerLabel")}
                </label>
                <input
                  type="text"
                  value={correctAnswer}
                  onChange={(e) => setCorrectAnswer(e.target.value)}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                {t("noteLabel")}
              </label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={2}
                className={inputClass}
                placeholder={t("notePlaceholder")}
              />
            </div>

            <div className="flex gap-3 mt-6">
              <button
                type="submit"
                disabled={isSubmitting || !questionText.trim()}
                className="flex-1 bg-brand-blue hover:bg-blue-600 disabled:bg-blue-300 dark:disabled:bg-blue-800 text-white px-6 py-2 rounded-lg font-medium transition-colors"
              >
                {isSubmitting ? t("adding") : t("submit")}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-6 py-2 bg-gray-300 dark:bg-gray-600 hover:bg-gray-400 dark:hover:bg-gray-500 text-gray-700 dark:text-gray-300 rounded-lg font-medium transition-colors"
              >
                {commonT("cancel")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
