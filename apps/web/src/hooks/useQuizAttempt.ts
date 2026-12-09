import { useState, useEffect, useCallback, useRef } from 'react';
import { useTranslations } from 'next-intl';
import { quizService } from '../lib/quiz';
import { useAuth } from '../contexts/AuthContext';
import { logger } from '../lib/logger';

interface Answer {
    question_id: string;
    selected_option: number;
    is_correct: boolean;
    updated_at?: string;
}

interface UseQuizAttemptProps {
    quizId: string;
    userId: string | undefined;
    totalQuestions: number;
    quizTitle?: string;
    localOnly?: boolean;
}

interface DatabaseAnswer {
    question_id: string;
    selected_option: number;
    is_correct: boolean;
    created_at: string;
}

interface QuizHistoryEntry {
    id: string;
    quiz_id: string;
    user_id: string;
    score: number;
    total_questions: number;
    answers: Answer[];
    started_at: string;
    finished_at: string;
    created_at: string;
    time_taken_seconds?: number;
    status: string;
    is_local: boolean;
    quizzes: { title: string };
}

export function useQuizAttempt({ quizId, userId, totalQuestions, quizTitle, localOnly = false }: UseQuizAttemptProps) {
    const t = useTranslations('quizzes');
    const { loading: authLoading } = useAuth();
    const [attemptId, setAttemptId] = useState<string | null>(null);
    const [answers, setAnswers] = useState<Record<string, Answer>>({}); // Map questionId -> Answer
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [startTime, setStartTime] = useState<number | null>(null);

    // Latest committed answers, mirrored into a ref so saveAnswer can restore
    // the exact prior value when a persist fails without taking `answers` as
    // a dependency (which would hand every consumer a new callback on every
    // answer).
    const answersRef = useRef<Record<string, Answer>>({});
    useEffect(() => {
        answersRef.current = answers;
    }, [answers]);

    // Initialize attempt
    useEffect(() => {
        if (localOnly) {
            setLoading(false);
            return;
        }

        if (!userId || !quizId) {
            setLoading(false);
            return;
        }

        const initAttempt = async () => {
            try {
                setLoading(true);
                // Mount is resume-only (#278): never insert here — the
                // attempt row is created on the Start click so started_at
                // anchors to play time, not page load.
                const resumed = await quizService.resumeActiveAttempt(quizId, userId);
                if (!resumed) return;
                const { attempt, answers: existingAnswers } = resumed;

                setAttemptId(attempt.id);
                setStartTime(new Date(attempt.started_at).getTime());

                // Hydrate answers
                const answersMap: Record<string, Answer> = {};
                existingAnswers.forEach((ans: DatabaseAnswer) => {
                    answersMap[ans.question_id] = {
                        question_id: ans.question_id,
                        selected_option: ans.selected_option,
                        is_correct: ans.is_correct,
                        updated_at: ans.created_at
                    };
                });

                // Merge with sessionStorage intelligently (T029: migrated from localStorage for PII protection)
                const localKey = `quiz_attempt_${quizId}_${userId}`;
                const localData = sessionStorage.getItem(localKey);
                if (localData) {
                    try {
                        const parsed: Record<string, Answer> = JSON.parse(localData);
                        Object.entries(parsed).forEach(([qId, localAns]) => {
                            const dbAns = answersMap[qId];
                            // Only use local answer if DB answer doesn't exist or local is newer
                            if (!dbAns || (localAns.updated_at && new Date(localAns.updated_at) > new Date(dbAns.updated_at || 0))) {
                                answersMap[qId] = localAns;
                            }
                        });
                        // Sync back merged state to sessionStorage
                        sessionStorage.setItem(localKey, JSON.stringify(answersMap));
                    } catch (e) {
                        logger.error('Error parsing local quiz data:', e);
                    }
                }
                
                setAnswers(answersMap);

            } catch (err) {
                logger.error('Failed to initialize quiz attempt:', err);
                // Non-blocking: the player continues offline and answers
                // stay in sessionStorage (banner renders the reason).
                setError(err instanceof Error ? err.message : null);
            } finally {
                setLoading(false);
            }
        };

        initAttempt();
    }, [quizId, userId, localOnly]);

    // Start the attempt on the Start CLICK (#278 H26): the server-side
    // start_quiz_attempt RPC inserts-or-returns atomically, so a double
    // click or two tabs converge on one active attempt. startingRef blocks
    // a second in-flight call while the first resolves (client-side UX
    // guard on top of the server's idempotency).
    const startingRef = useRef(false);
    const beginAttempt = useCallback(async () => {
        if (localOnly || !userId || !quizId) return null;
        if (startingRef.current) return null;
        startingRef.current = true;
        try {
            const attempt = await quizService.startOrResumeAttempt(quizId, userId);
            setAttemptId(attempt.id);
            if (attempt.started_at) {
                setStartTime(new Date(attempt.started_at).getTime());
            }
            return attempt;
        } catch (err) {
            logger.error('Failed to start quiz attempt:', err);
            // Non-blocking: the player continues locally (same contract as
            // the mount-resume failure path above).
            setError(err instanceof Error ? err.message : null);
            return null;
        } finally {
            startingRef.current = false;
        }
    }, [localOnly, userId, quizId]);

    // Save answer. Returns true when the answer is in the state it was meant
    // to end in: persisted to the cloud, or kept locally on purpose
    // (localOnly / no attempt yet / guest). Returns false when the cloud write
    // failed and the optimistic update was rolled back.
    //
    // It never rejects (#419): the caller in the player is fire-and-forget, so
    // a rejection here became an unhandled promise rejection. Failures are
    // reported through `error` (rendered as a banner) and the false return.
    const saveAnswer = useCallback(async (questionId: string, selectedOption: number, isCorrect: boolean): Promise<boolean> => {
        const timestamp = new Date().toISOString();
        const newAnswer: Answer = { 
            question_id: questionId, 
            selected_option: selectedOption, 
            is_correct: isCorrect,
            updated_at: timestamp
        };

        // Capture the answer this one replaces, before the optimistic write.
        const hadPrevious = Object.prototype.hasOwnProperty.call(answersRef.current, questionId);
        const previousAnswer = hadPrevious ? answersRef.current[questionId] : undefined;

        // Optimistic update - ALWAYS update local state first
        setAnswers(prev => {
            const next = { ...prev, [questionId]: newAnswer };
            // Save to session storage (T029: migrated from localStorage for PII protection)
            if (userId) {
                sessionStorage.setItem(`quiz_attempt_${quizId}_${userId}`, JSON.stringify(next));
            }
            return next;
        });

        if (localOnly || !attemptId || !userId) {
            return true;
        }

        try {
            setSaving(true);
            setError(null);
            await quizService.saveAnswer(attemptId, questionId, selectedOption, isCorrect);
            return true;
        } catch (err) {
            logger.error('Failed to save answer to DB:', err);
            // Roll the optimistic write back (#419). Leaving it in state and
            // in sessionStorage made an unsaved answer look saved - the next
            // mount prefers the local copy over the DB row, and finishing the
            // attempt re-grades from the DB, so the score and the visible
            // selection disagreed. Restoring the previous answer (or dropping
            // the entry when there was none) also lets the player's
            // savedAnswers effect hand the question back to the student.
            setAnswers(prev => {
                const next = { ...prev };
                if (previousAnswer) {
                    next[questionId] = previousAnswer;
                } else {
                    delete next[questionId];
                }
                if (userId) {
                    sessionStorage.setItem(`quiz_attempt_${quizId}_${userId}`, JSON.stringify(next));
                }
                return next;
            });
            setError(err instanceof Error ? err.message : t('saveAnswerCloudError'));
            return false;
        } finally {
            setSaving(false);
        }
    }, [attemptId, userId, quizId, localOnly, t]);

    // Finish attempt
    const finishAttempt = useCallback(async (score: number, timeTakenSeconds?: number) => {
        const finishedAt = new Date().toISOString();
        const answersArray = Object.values(answers);

        // Prepare local history entry
        const historyEntry: QuizHistoryEntry = {
            id: attemptId || `local_${Date.now()}`,
            quiz_id: quizId,
            user_id: userId || 'guest',
            score,
            total_questions: totalQuestions,
            answers: answersArray,
            started_at: startTime ? new Date(startTime).toISOString() : finishedAt,
            finished_at: finishedAt,
            created_at: finishedAt,
            time_taken_seconds: timeTakenSeconds,
            status: 'completed',
            is_local: !attemptId,
            quizzes: { title: quizTitle || t('defaultExamTitle') } // Mock the relation for history page
        };

        // Always save to session history first (T029: migrated from localStorage for PII protection)
        try {
            const localHistoryStr = sessionStorage.getItem('quiz_history');
            const localHistory: QuizHistoryEntry[] = localHistoryStr ? JSON.parse(localHistoryStr) : [];
            // Avoid duplicates if attemptId exists
            const filteredHistory = localHistory.filter((h: QuizHistoryEntry) => h.id !== attemptId);
            sessionStorage.setItem('quiz_history', JSON.stringify([historyEntry, ...filteredHistory]));
        } catch {
            // ignore
        }

        // Clear current attempt progress
        if (userId) {
            sessionStorage.removeItem(`quiz_attempt_${quizId}_${userId}`);
        } else {
            sessionStorage.removeItem(`quiz_attempt_${quizId}_guest`);
        }

        // If logged in and have attemptId, sync to DB. Grading is
        // server-authoritative (spec 030): the RPC re-grades every saved
        // answer and returns the trusted score/total, which patch the local
        // history entry so the history page shows authoritative numbers even
        // before its next DB fetch.
        if (!localOnly && attemptId && userId) {
            try {
                setSaving(true);
                const server = await quizService.finishAttempt(attemptId, timeTakenSeconds);
                try {
                    const localHistoryStr = sessionStorage.getItem('quiz_history');
                    const localHistory: QuizHistoryEntry[] = localHistoryStr ? JSON.parse(localHistoryStr) : [];
                    sessionStorage.setItem('quiz_history', JSON.stringify(localHistory.map((h: QuizHistoryEntry) => (
                        h.id === attemptId
                            ? { ...h, score: server.score, total_questions: server.totalQuestions }
                            : h
                    ))));
                } catch {
                    // ignore
                }
                return {
                    score: server.score,
                    totalQuestions: server.totalQuestions,
                    answers: server.answers,
                };
            } catch (err) {
                if (err instanceof Error) {
                    setError(err.message);
                } else {
                    setError("An unknown error occurred");
                }
                throw err;
            } finally {
                setSaving(false);
            }
        }
        return null;
    }, [attemptId, answers, totalQuestions, quizId, userId, startTime, quizTitle, localOnly, t]);

    return {
        attemptId,
        answers,
        loading,
        saving,
        error,
        startTime,
        beginAttempt,
        saveAnswer,
        finishAttempt,
        isGuest: !authLoading && !userId
    };
}
