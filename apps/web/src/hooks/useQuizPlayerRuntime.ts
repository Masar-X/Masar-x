import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { logger } from "../lib/logger";

type Quiz = {
  id: string;
  title: string;
  description?: string;
  duration_seconds?: number;
};

type Question = {
  id: string;
  question: string;
  options: string[];
  /** Optional: absent for DB quizzes (spec 040 column grants). */
  correct_answer?: number;
  explanation?: string;
  image_url?: string;
};

type SavedAnswer = {
  selected_option: number;
  is_correct: boolean;
};

export function useQuizPlayerRuntime(props: {
  quizId?: string;
  quiz: Quiz | null;
  questions: Question[];
  savedAnswers: Record<string, SavedAnswer>;
  attemptStartTime: number | null;
  score: number;
  saveAnswer: (
    questionId: string,
    selectedOption: number,
    isCorrect: boolean,
  ) => Promise<boolean> | void;
  saveFinishAttempt: (
    score: number,
    timeTakenSeconds?: number,
  ) => Promise<
    | void
    | {
        score: number;
        totalQuestions: number;
        answers: Array<{
          question_id: string;
          selected_option: number;
          is_correct: boolean;
        }>;
      }
    | null
  >;
  trackEvent: (event: string, payload?: Record<string, unknown>) => void;
  onComplete?: (score: number) => void;
  // #278: called by startQuiz — creates-or-returns the attempt row
  // server-side and returns its started_at (null/void when the player is
  // running locally, e.g. guests or an RPC failure).
  onBeginAttempt?: () => Promise<{ started_at: string | null } | null> | { started_at: string | null } | null;
}) {
  const {
    quizId,
    quiz,
    questions,
    savedAnswers,
    attemptStartTime,
    score,
    saveAnswer,
    saveFinishAttempt,
    trackEvent,
    onComplete,
    onBeginAttempt,
  } = props;

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isAnswered, setIsAnswered] = useState(false);
  const [showResults, setShowResults] = useState(false);
  const [hasStarted, setHasStarted] = useState(false);

  const [timeLeftSeconds, setTimeLeftSeconds] = useState<number | null>(null);
  const [timeTakenSeconds, setTimeTakenSeconds] = useState<number | null>(null);
  const [endedByTimeout, setEndedByTimeout] = useState(false);

  const endTimeMsRef = useRef<number | null>(null);
  // #278 H25: click-time anchor used when no server attempt exists (guests
  // or a failed RPC) so time_taken_seconds never silently becomes 0.
  const startClockMsRef = useRef<number | null>(null);
  const finishingRef = useRef(false);
  // T038: Use ref for score to avoid recreating finishQuiz callback on every score change
  const scoreRef = useRef(score);
  scoreRef.current = score;

  const currentQuestion = useMemo(
    () => questions[currentQuestionIndex] ?? null,
    [questions, currentQuestionIndex],
  );

  const finishQuiz = useCallback(
    async (timeout = false) => {
      if (finishingRef.current) return;
      finishingRef.current = true;

      if (timeout) setEndedByTimeout(true);

      const finishedAtMs = Date.now();
      // Anchor order: server started_at (authed) → Start-click clock
      // (guests/RPC failure, #278 H25) → finish time (degenerate).
      const startedAtMs =
        attemptStartTime || startClockMsRef.current || finishedAtMs;
      const takenSeconds = Math.max(
        0,
        Math.round((finishedAtMs - startedAtMs) / 1000),
      );

      setTimeTakenSeconds(takenSeconds);
      setShowResults(true);

      // T038: Use current score from ref to avoid dependency issues
      const currentScore = scoreRef.current;

      try {
        await saveFinishAttempt(currentScore, takenSeconds);
      } catch (err) {
        // surfaced via logger until an i18n key exists
        logger.error("Failed to finish quiz attempt:", err);
      }

      trackEvent("quiz_completed", {
        quiz_id: quizId,
        score: currentScore,
        total: questions.length,
        ended_by_timeout: timeout,
      });

      if (onComplete) onComplete(currentScore);
    },
    [
      attemptStartTime,
      onComplete,
      questions.length,
      quizId,
      saveFinishAttempt,
      // T038: Removed score from dependencies to prevent timer reset bug
      trackEvent,
    ],
  );

  const formatTime = useCallback((totalSeconds: number) => {
    const s = Math.max(0, totalSeconds);
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, "0")}`;
  }, []);

  const startQuiz = useCallback(() => {
    void (async () => {
      const now = Date.now();
      const durationSeconds =
        typeof quiz?.duration_seconds === "number" ? quiz.duration_seconds : null;

      // #278 H25/H26: the attempt row is created (server-side, atomically)
      // on this click — not on mount — so started_at anchors to play time.
      const attempt = await onBeginAttempt?.();
      const attemptStartedAtMs =
        attempt && typeof attempt.started_at === "string" && attempt.started_at
          ? new Date(attempt.started_at).getTime()
          : null;
      if (attemptStartedAtMs === null) startClockMsRef.current = now;

      if (durationSeconds && durationSeconds > 0) {
        // Resume semantics: a resumed attempt's clock runs from its server
        // started_at, so an abandoned attempt cannot re-arm a full timer.
        endTimeMsRef.current = attemptStartedAtMs
          ? attemptStartedAtMs + durationSeconds * 1000
          : now + durationSeconds * 1000;
        setTimeLeftSeconds(
          Math.max(
            0,
            Math.ceil(((endTimeMsRef.current ?? now) - now) / 1000),
          ),
        );
      } else {
        endTimeMsRef.current = null;
        setTimeLeftSeconds(null);
      }

      setHasStarted(true);
      trackEvent("quiz_started", { quiz_id: quizId, title: quiz?.title });
    })();
  }, [onBeginAttempt, quiz?.duration_seconds, quiz?.title, quizId, trackEvent]);

  useEffect(() => {
    if (!hasStarted || showResults) return;
    if (!endTimeMsRef.current) return;

    const interval = window.setInterval(() => {
      if (!endTimeMsRef.current) return;
      const remaining = Math.max(
        0,
        Math.ceil((endTimeMsRef.current - Date.now()) / 1000),
      );
      setTimeLeftSeconds(remaining);
      if (remaining === 0) {
        window.clearInterval(interval);
        finishQuiz(true);
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [hasStarted, showResults, finishQuiz]);

  useEffect(() => {
    if (questions.length > 0) {
      const currentQ = questions[currentQuestionIndex];
      const savedAnswer = savedAnswers[currentQ.id];

      if (savedAnswer) {
        setSelectedOption(savedAnswer.selected_option);
        setIsAnswered(true);
      } else {
        setSelectedOption(null);
        setIsAnswered(false);
      }
    }
  }, [currentQuestionIndex, questions, savedAnswers]);

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasStarted && !showResults && questions.length > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [showResults, questions.length, hasStarted]);

  const handleOptionSelect = useCallback(
    (index: number) => {
      if (isAnswered) return;
      setSelectedOption(index);
    },
    [isAnswered],
  );

  const handleSubmitAnswer = useCallback(() => {
    if (selectedOption === null) return;
    const q = questions[currentQuestionIndex];

    // The key never reaches the client for DB quizzes (spec 040) — local
    // correctness is unknown until the server re-grades. Locally-generated
    // quizzes (quizData) still carry their own key.
    const isCorrect =
      q.correct_answer === undefined
        ? false
        : Number(selectedOption) === Number(q.correct_answer);

    setIsAnswered(true);
    // #419: the save is fire-and-forget, so the rejection must be absorbed
    // here too. saveAnswer resolves false instead of throwing, and this catch
    // only keeps a future rejection from becoming an unhandled one.
    void Promise.resolve(saveAnswer(q.id, selectedOption, isCorrect)).catch(
      (err) => {
        logger.error("Quiz answer submit failed:", err);
      },
    );

    trackEvent("question_answered", {
      quiz_id: quizId,
      question_index: currentQuestionIndex,
      is_correct: isCorrect,
    });
  }, [
    currentQuestionIndex,
    questions,
    quizId,
    saveAnswer,
    selectedOption,
    trackEvent,
  ]);

  const handleNextQuestion = useCallback(() => {
    if (currentQuestionIndex < questions.length - 1) {
      setCurrentQuestionIndex((prev) => prev + 1);
    } else {
      finishQuiz();
    }
  }, [currentQuestionIndex, finishQuiz, questions.length]);

  const handlePreviousQuestion = useCallback(() => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  }, [currentQuestionIndex]);

  const resetRuntime = useCallback(() => {
    setCurrentQuestionIndex(0);
    setSelectedOption(null);
    setIsAnswered(false);
    setShowResults(false);
    setHasStarted(false);
    setTimeLeftSeconds(null);
    setTimeTakenSeconds(null);
    setEndedByTimeout(false);
    endTimeMsRef.current = null;
    startClockMsRef.current = null;
    finishingRef.current = false;
  }, []);

  const durationMinutes = useMemo(() => {
    return quiz?.duration_seconds ? Math.round(quiz.duration_seconds / 60) : null;
  }, [quiz?.duration_seconds]);

  return {
    currentQuestion,
    currentQuestionIndex,
    selectedOption,
    isAnswered,
    showResults,
    hasStarted,
    timeLeftSeconds,
    timeTakenSeconds,
    endedByTimeout,
    durationMinutes,
    formatTime,
    startQuiz,
    finishQuiz,
    handleOptionSelect,
    handleSubmitAnswer,
    handleNextQuestion,
    handlePreviousQuestion,
    resetRuntime,
  };
}
