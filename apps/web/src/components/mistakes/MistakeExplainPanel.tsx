"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Sparkles, X } from "lucide-react";

import MathDisplay from "@/components/MathDisplay";
import { consumeTextStream } from "@/lib/ai/stream-reader";
import { logger } from "@/lib/logger";
import { mistakeService, type StudentMistake } from "@/lib/supabase/mistakes";

/**
 * "اشرحلي ليه غلطت (ZANE)" side panel. Streams an explanation from
 * /api/ai/chat (mode: mistake_explain) and caches it twice: on the mistake
 * row (ai_explanation) and in localStorage, so reopening never re-bills
 * the AI call.
 */

const storageKey = (id: string) => `mx:mistake-explain:${id}`;

type PanelStatus = "loading" | "done" | "error";

/**
 * Why the request failed. The panel used to collapse every failure into one
 * "try again" state, which is untrue for a deployment without an AI key
 * (503 ai_chat_disabled) and for the service worker's offline fallback: in
 * both cases retrying repeats the same answer, and the cause stays invisible.
 */
type FailureKind = "unavailable" | "offline" | "auth" | "retryable" | "failed";

interface PanelFailure {
  kind: FailureKind;
  status: number | null;
  code: string | null;
}

/** Set by `apps/web/public/sw.template.js` on its offline fallback response. */
const SW_OFFLINE_HEADER = "x-masarx-sw";
const SW_OFFLINE_VALUE = "offline-fallback";
/** Returned by /api/ai/chat when the deployment has no gateway key. */
const AI_DISABLED_CODE = "ai_chat_disabled";

const FAILURE_MESSAGE_KEY: Record<FailureKind, string> = {
  unavailable: "unavailable",
  offline: "offline",
  auth: "auth",
  retryable: "error",
  failed: "error",
};

function canRetry(kind: FailureKind): boolean {
  return kind === "offline" || kind === "retryable";
}

async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const body = (await response.json()) as { error?: unknown } | null;
    return typeof body?.error === "string" ? body.error : null;
  } catch {
    return null;
  }
}

async function classifyFailure(response: Response): Promise<PanelFailure> {
  const swHeader = response.headers.get(SW_OFFLINE_HEADER);
  if (swHeader === SW_OFFLINE_VALUE) {
    return { kind: "offline", status: response.status, code: swHeader };
  }
  const code = await readErrorCode(response);
  if (code === AI_DISABLED_CODE) {
    return { kind: "unavailable", status: response.status, code };
  }
  if (response.status === 401) {
    return { kind: "auth", status: response.status, code };
  }
  if (response.status === 429 || response.status >= 500) {
    return { kind: "retryable", status: response.status, code };
  }
  return { kind: "failed", status: response.status, code };
}

function readLocalCache(id: string): string | null {
  try {
    const raw = localStorage.getItem(storageKey(id));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { text?: string };
    return typeof parsed.text === "string" && parsed.text.trim()
      ? parsed.text
      : null;
  } catch {
    return null;
  }
}

function writeLocalCache(id: string, text: string) {
  try {
    localStorage.setItem(storageKey(id), JSON.stringify({ text }));
  } catch {
    // storage full / private mode — DB cache still covers us
  }
}

function buildPrompt(m: StudentMistake): string {
  const lines = [
    `<user_message>`,
    `Subject: ${m.subject ?? "n/a"}`,
    `Quiz: ${m.quiz_title ?? "n/a"}`,
    `Question: ${m.question_text}`,
    m.wrong_answer ? `Student's wrong answer: ${m.wrong_answer}` : null,
    m.correct_answer ? `Correct answer: ${m.correct_answer}` : null,
    m.explanation ? `Stored explanation: ${m.explanation}` : null,
    m.note ? `Student note: ${m.note}` : null,
    `</user_message>`,
  ];
  return lines.filter(Boolean).join("\n");
}

interface MistakeExplainPanelProps {
  mistake: StudentMistake | null;
  onClose: () => void;
}

export function MistakeExplainPanel({
  mistake,
  onClose,
}: MistakeExplainPanelProps) {
  const t = useTranslations("mistakes.explain");
  const commonT = useTranslations("common");
  const locale = useLocale();

  const [text, setText] = useState("");
  const [status, setStatus] = useState<PanelStatus>("loading");
  const [failure, setFailure] = useState<PanelFailure | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  // Guards against a stale stream writing into a panel that already moved
  // on to another mistake.
  const requestIdRef = useRef(0);

  const fetchExplanation = useCallback(async (m: StudentMistake) => {
    const requestId = ++requestIdRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setText("");
    setFromCache(false);
    setFailure(null);
    setStatus("loading");

    try {
      const response = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: buildPrompt(m),
          mode: "mistake_explain",
        }),
        signal: controller.signal,
      });

      if (!response.ok) {
        const failure = await classifyFailure(response);
        if (requestIdRef.current !== requestId) return;
        logger.warn("Mistake explanation request failed", {
          status: failure.status,
          code: failure.code,
        });
        setFailure(failure);
        setStatus("error");
        return;
      }

      if (!response.body) {
        if (requestIdRef.current !== requestId) return;
        logger.warn("Mistake explanation request failed", {
          status: response.status,
          code: "empty_body",
        });
        setFailure({
          kind: "retryable",
          status: response.status,
          code: "empty_body",
        });
        setStatus("error");
        return;
      }

      const full = await consumeTextStream(response, (soFar) => {
        if (requestIdRef.current === requestId) setText(soFar);
      });

      if (requestIdRef.current !== requestId) return;
      setText(full);
      setStatus("done");

      // Persist the explanation — DB first (cross-device), localStorage as
      // the always-available fallback.
      writeLocalCache(m.id, full);
      void mistakeService
        .saveAiExplanation(m.id, full)
        .catch((e) =>
          logger.warn("Failed to cache mistake explanation", {
            error: e instanceof Error ? e.message : String(e),
          }),
        );
    } catch (error) {
      if (controller.signal.aborted) return;
      if (requestIdRef.current !== requestId) return;
      // A thrown fetch or a stream that died mid-way is a network failure,
      // not a classified response: retryable, but not "you are offline" —
      // only the service worker's fallback response says that.
      const code = error instanceof Error ? error.name : "unknown";
      logger.warn("Mistake explanation request failed", {
        status: null,
        code,
        error: error instanceof Error ? error.message : String(error),
      });
      setFailure({ kind: "retryable", status: null, code });
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!mistake) return;

    // Cache ladder: DB column → localStorage → live AI call.
    if (mistake.ai_explanation?.trim()) {
      requestIdRef.current += 1;
      abortRef.current?.abort();
      setText(mistake.ai_explanation);
      setFromCache(true);
      setStatus("done");
      return;
    }
    const cached = readLocalCache(mistake.id);
    if (cached) {
      requestIdRef.current += 1;
      abortRef.current?.abort();
      setText(cached);
      setFromCache(true);
      setStatus("done");
      return;
    }
    void fetchExplanation(mistake);
  }, [mistake, fetchExplanation]);

  useEffect(() => {
    if (!mistake) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [mistake, onClose]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
    },
    [],
  );

  if (!mistake) return null;

  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true">
      <button
        type="button"
        aria-label={commonT("cancel")}
        onClick={onClose}
        className="absolute inset-0 bg-black/50 backdrop-blur-[2px]"
      />
      <aside className="absolute end-0 top-0 h-full w-full max-w-md bg-white dark:bg-gray-800 shadow-2xl border-s border-gray-200 dark:border-gray-700 flex flex-col">
        <header className="flex items-center gap-3 px-4 py-4 border-b border-gray-100 dark:border-gray-700">
          <div className="w-9 h-9 rounded-xl bg-brand-blue/10 text-brand-blue dark:text-cyan-400 flex items-center justify-center">
            <Sparkles className="w-5 h-5" aria-hidden />
          </div>
          <div className="flex-1 min-w-0">
            <h2 className="text-base font-extrabold text-gray-900 dark:text-white leading-tight">
              {t("title")}
            </h2>
            {fromCache && (
              <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                {t("cached")}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="p-2 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/30">
          {mistake.subject && (
            <span className="inline-block px-2 py-0.5 rounded-full text-[11px] font-bold bg-brand-blue/10 text-brand-blue dark:text-cyan-400 border border-brand-blue/20 mb-2">
              {mistake.subject}
            </span>
          )}
          <div className="text-sm font-semibold text-gray-800 dark:text-gray-100 leading-relaxed">
            <MathDisplay latex={mistake.question_text} />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4">
          {status === "loading" && (
            <div className="space-y-3" aria-label={t("loading")}>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-4 rounded-lg bg-gray-200 dark:bg-gray-700 animate-pulse"
                  style={{ width: `${85 - i * 15}%` }}
                />
              ))}
              <p className="text-xs text-gray-400 dark:text-gray-500 pt-2">
                {t("loading")}
              </p>
            </div>
          )}

          {status === "error" && (
            <div className="text-center py-8">
              <p className="text-sm text-gray-600 dark:text-gray-300 mb-4">
                {t(FAILURE_MESSAGE_KEY[failure?.kind ?? "failed"])}
              </p>
              {failure?.kind === "auth" && (
                <a
                  href={`/${locale}/login`}
                  className="inline-block px-4 py-2 bg-brand-blue hover:bg-blue-600 text-white rounded-lg text-sm font-bold transition-colors"
                >
                  {t("signIn")}
                </a>
              )}
              {canRetry(failure?.kind ?? "failed") && (
                <button
                  type="button"
                  onClick={() => void fetchExplanation(mistake)}
                  className="px-4 py-2 bg-brand-blue hover:bg-blue-600 text-white rounded-lg text-sm font-bold transition-colors"
                >
                  {t("retry")}
                </button>
              )}
            </div>
          )}

          {(status === "done" || status === "loading") && text && (
            <div className="text-sm text-gray-700 dark:text-gray-200 leading-relaxed whitespace-pre-wrap">
              {text}
              {status === "loading" && (
                <span className="inline-block w-2 h-4 ms-1 bg-brand-blue animate-pulse rounded-sm align-middle" />
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
