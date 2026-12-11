/**
 * Mobile quiz service - mirrors apps/web/src/lib/quiz.ts calls against
 * the SAME Supabase tables (quiz_attempts, quiz_answers) so attempts
 * started on mobile continue on web and vice versa (spec US2 / US4).
 *
 * Guest behavior matches the web: attempts run locally and results are
 * kept on-device only (read-cache), never written anonymously.
 */
import type { SupabaseClient } from "masarx-shared/supabase";

import type {
  PlayerQuestion,
  QuizAnswerRow,
  QuizAttemptRow,
} from "../types/quiz";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CACHE_PREFIX, cacheGet, cacheSet } from "../read-cache";

const GUEST_RESULTS_CACHE_PREFIX = "quiz_guest_result:";

export async function fetchQuizWithQuestions(
  supabase: SupabaseClient,
  quizId: string,
): Promise<{
  title: string;
  description: string | null;
  durationSeconds: number | null;
  questions: PlayerQuestion[];
}> {
  const { data: quiz, error: quizError } = await supabase
    .from("quizzes")
    .select("id, title, description, duration_seconds")
    .eq("id", quizId)
    .maybeSingle<{
      id: string;
      title: string;
      description: string | null;
      duration_seconds: number | null;
    }>();
  if (quizError) throw quizError;
  if (!quiz) throw new Error("quiz_not_found");

  const { data: questions, error: questionsError } = await supabase
    .from("quiz_questions")
    // Key-less column select (spec 040): the answer key never
    // reaches the client; grading is server-authoritative.
    .select("id, quiz_id, question, options, explanation, image_url, order_index")
    .eq("quiz_id", quizId)
    .order("order_index", { ascending: true });
  if (questionsError) throw questionsError;

  const rows = (questions ?? []) as Array<{
    id: string;
    quiz_id: string;
    question: string;
    options: string[] | null;
    explanation: string | null;
    image_url: string | null;
    order_index: number;
  }>;

  return {
    title: quiz.title,
    description: quiz.description,
    durationSeconds: typeof quiz.duration_seconds === "number" ? quiz.duration_seconds : null,
    questions: rows.map((row) => ({
      id: row.id,
      question: row.question,
      options: Array.isArray(row.options) ? row.options : [],
      explanation: row.explanation,
    })),
  };
}

/** Start (or resume) the signed-in user's open attempt, mirroring the web. */
export async function startAttempt(
  supabase: SupabaseClient,
  quizId: string,
  userId: string,
): Promise<QuizAttemptRow> {
  const { data: existing, error: existingError } = await supabase
    .from("quiz_attempts")
    .select("*")
    .eq("quiz_id", quizId)
    .eq("user_id", userId)
    .is("finished_at", null)
    .limit(1)
    .maybeSingle<QuizAttemptRow>();
  if (existingError) throw existingError;
  if (existing) return existing;

  const { data: created, error: createError } = await supabase
    .from("quiz_attempts")
    .insert({
      quiz_id: quizId,
      user_id: userId,
      score: 0,
      total_questions: 0,
      started_at: new Date().toISOString(),
    })
    .select("*")
    .single<QuizAttemptRow>();
  if (createError) throw createError;
  return created;
}

export async function saveAnswer(
  supabase: SupabaseClient,
  attemptId: string,
  questionId: string,
  selectedOption: number,
  isCorrect: boolean,
): Promise<void> {
  const payload: QuizAnswerRow = {
    attempt_id: attemptId,
    question_id: questionId,
    selected_option: selectedOption,
    is_correct: isCorrect,
    created_at: new Date().toISOString(),
  };
  const { error } = await supabase
    .from("quiz_answers")
    .upsert(payload, { onConflict: "attempt_id,question_id" });
  if (error) throw error;
}

/** Per-question answer payload written into the attempt's `answers` jsonb (web parity). */
export interface AttemptAnswerPayload {
  question_id: string;
  selected_option: number;
  is_correct: boolean;
}

/**
 * Finish the attempt (spec 030): grading is server-authoritative. The
 * finish_quiz_attempt RPC re-grades every saved answer against the
 * server-side answer key, overwrites the client-sent is_correct flags,
 * computes score/total server-side, and rebuilds the answers jsonb
 * (answered rows only, order_index-ordered) — the client no longer sends
 * score, total, or an answers payload. The returned numbers and graded
 * answers are the trusted ones the results screen displays.
 */
export async function finishAttempt(
  supabase: SupabaseClient,
  attemptId: string,
  details: { timeTakenSeconds?: number | null } = {},
): Promise<{
  score: number;
  totalQuestions: number;
  answers: AttemptAnswerPayload[];
}> {
  const { data, error } = await supabase.rpc("finish_quiz_attempt", {
    p_attempt_id: attemptId,
    p_time_taken_seconds: details.timeTakenSeconds ?? null,
  });
  if (error) throw error;

  const result = (data ?? {}) as {
    score?: number;
    total_questions?: number;
    answers?: AttemptAnswerPayload[];
  };
  return {
    score: result.score ?? 0,
    totalQuestions: result.total_questions ?? 0,
    answers: Array.isArray(result.answers) ? result.answers : [],
  };
}

export interface CompleteQuizAttemptParams {
  supabase: SupabaseClient;
  quizId: string;
  quizTitle: string;
  userId: string | null | undefined;
  questions: PlayerQuestion[];
  answers: Array<number | null>;
  timeTakenSeconds: number;
}

export interface CompleteQuizAttemptResult {
  /**
   * Server-graded score, or null when the attempt could not be graded.
   * Guest attempts are always null: the answer key never reaches the client
   * (spec 040 column grants) and a guest has no server attempt for
   * finish_quiz_attempt to re-grade, so there is no trustworthy number to
   * show (issue #425).
   */
  score: number | null;
  total: number;
  savedToServer: boolean;
  isGuest: boolean;
  gradedAnswers?: AttemptAnswerPayload[];
}

function isQuestionCorrect(
  question: PlayerQuestion,
  choice: number | null | undefined,
): boolean {
  // DB-fetched questions omit correctAnswer (spec 040 column grants);
  // local correctness is false until finish_quiz_attempt grades server-side.
  return (
    question.correctAnswer !== undefined &&
    choice !== null &&
    choice !== undefined &&
    choice === question.correctAnswer
  );
}

/**
 * Complete a mobile quiz attempt (web parity):
 * - Signed-in users persist answers and receive server-authoritative
 *   score/total/gradedAnswers from finish_quiz_attempt.
 * - Guests save locally via saveGuestResult without a score: client-side
 *   answer-key grading is impossible (spec 040) and there is no server
 *   attempt to re-grade, so the result carries no score rather than a
 *   fabricated 0 (issue #425).
 */
export async function completeQuizAttempt({
  supabase,
  quizId,
  quizTitle,
  userId,
  questions,
  answers,
  timeTakenSeconds,
}: CompleteQuizAttemptParams): Promise<CompleteQuizAttemptResult> {
  const answersPayload: AttemptAnswerPayload[] = questions.map((q, i) => ({
    question_id: q.id,
    selected_option: answers[i] ?? -1,
    is_correct: isQuestionCorrect(q, answers[i]),
  }));
  if (userId) {
    const attempt = await startAttempt(supabase, quizId, userId);
    for (let i = 0; i < questions.length; i += 1) {
      const choice = answers[i];
      if (choice === null || choice === undefined) continue;
      await saveAnswer(
        supabase,
        attempt.id,
        questions[i].id,
        choice,
        isQuestionCorrect(questions[i], choice),
      );
    }
    const graded = await finishAttempt(supabase, attempt.id, {
      timeTakenSeconds,
    });
    return {
      score: graded.score,
      total: graded.totalQuestions,
      savedToServer: true,
      isGuest: false,
      gradedAnswers: graded.answers,
    };
  }

  // No score, and no per-question correctness: both would be fabricated.
  // isQuestionCorrect() is false for every DB-fetched question because the
  // answer key is withheld from clients (spec 040), which is exactly why
  // guests used to see 0 out of N after answering correctly (issue #425).
  await saveGuestResult(quizId, {
    quizId,
    total: questions.length,
    finishedAt: new Date().toISOString(),
    title: quizTitle,
    timeTakenSeconds,
    answers: answersPayload.map((a) => ({
      questionId: a.question_id,
      selected: a.selected_option,
    })),
  });

  return {
    score: null,
    total: questions.length,
    savedToServer: false,
    isGuest: true,
  };
}

/**
 * The score label a finished attempt may render, or null when there is none.
 * Guests practise without a score (owner decision on issue #425): their
 * attempt is never graded, so nothing is shown or stored for them.
 */
export function formatAttemptScore(result: {
  score: number | null;
  total: number;
}): string | null {
  if (result.score === null) return null;
  return `${result.score} / ${result.total}`;
}

export interface GuestAnswerEntry {
  questionId: string;
  selected: number;
  /** Absent when the attempt was never graded (issue #425); legacy entries carry false. */
  isCorrect?: boolean;
}

/**
 * Local guest attempt (spec 019 C6/T096). Extended with title,
 * timeTakenSeconds and per-question answers so guest attempts remain
 * fully reviewable offline. All fields optional for backward
 * compatibility with results stored before spec 019.
 */
interface GuestResult {
  quizId: string;
  /** Absent when the attempt was never graded (issue #425); legacy entries carry 0. */
  score?: number;
  total: number;
  finishedAt: string;
  title?: string;
  timeTakenSeconds?: number | null;
  answers?: GuestAnswerEntry[];
}

/** Guest results stay on-device (parity with the web's sessionStorage flow). */
export async function saveGuestResult(quizId: string, result: GuestResult): Promise<void> {
  await cacheSet(`${GUEST_RESULTS_CACHE_PREFIX}${quizId}`, result, 24 * 30);
}

export async function getGuestResult(quizId: string): Promise<GuestResult | null> {
  return cacheGet<GuestResult>(`${GUEST_RESULTS_CACHE_PREFIX}${quizId}`).then(
    (hit) => hit?.payload ?? null,
  );
}

interface GuestResultEntry {
  quizId: string;
  result: GuestResult;
}

/**
 * Enumerate on-device guest results for the attempts history
 * (spec §2.5): an AsyncStorage key scan over the
 * `quiz_guest_result:` prefix. One entry per quiz (the latest attempt
 * — the cache key is per-quiz). Malformed/legacy entries are skipped.
 */
export async function listGuestResults(): Promise<GuestResultEntry[]> {
  try {
    const keys = await AsyncStorage.getAllKeys();
    // AsyncStorage keys carry the read-cache envelope prefix; strip it so
    // cacheGet does not double-prefix (the history screen read an empty list
    // before this fix — the raw 'quiz_guest_result:' filter never matched).
    const storagePrefix = `${CACHE_PREFIX}${GUEST_RESULTS_CACHE_PREFIX}`;
    const entries = await Promise.all(
      keys
        .filter((key) => key.startsWith(storagePrefix))
        .map(async (key) => {
          const hit = await cacheGet<GuestResult>(key.slice(CACHE_PREFIX.length));
          if (!hit?.payload || typeof hit.payload.quizId !== "string") return null;
          return { quizId: hit.payload.quizId, result: hit.payload } satisfies GuestResultEntry;
        }),
    );
    return entries.filter((entry): entry is GuestResultEntry => entry !== null);
  } catch {
    return [];
  }
}