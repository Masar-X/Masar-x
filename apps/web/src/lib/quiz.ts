import { supabase } from './supabase';
import { startOrResumeQuizAttempt } from 'masarx-shared/quiz';
import type { AttemptInput } from 'masarx-shared/progress';

// quiz_attempts row shape (generated schema); startOrResumeAttempt's RPC
// returns jsonb and is cast to this.
export type QuizAttemptRow = {
    id: string;
    quiz_id: string | null;
    user_id: string | null;
    score: number;
    total_questions: number;
    started_at: string | null;
    finished_at: string | null;
    time_taken_seconds: number | null;
    answers: unknown;
    created_at: string | null;
    updated_at: string | null;
};



export interface QuizData {
    id?: string;
    title: string;
    description?: string;
    summary_id?: string | null;
    questions: {
        id?: string;
        question: string;
        options: string[];
        correctAnswer: number;
        explanation?: string;
        imageUrl?: string;
    }[];
}

export class QuizService {
    async submitQuickQuizForReview(userId: string, quizData: QuizData) {
        try {
            const { data: quiz, error: quizError } = await supabase
                .from('quizzes')
                .insert({
                    title: quizData.title,
                    description: quizData.description ?? null,
                    user_id: userId,
                    source_type: 'quick_quiz_submission',
                    status: 'pending',
                    summary_id: quizData.summary_id ?? null,
                })
                .select('id')
                .single();

            if (quizError) throw quizError;
            const quizId = (quiz as { id: string }).id;

            const questionsToInsert = quizData.questions.map((q, index) => ({
                quiz_id: quizId,
                question: q.question,
                options: q.options,
                correct_answer: q.correctAnswer,
                explanation: q.explanation,
                image_url: q.imageUrl,
                order_index: index,
            }));

            const { error: questionsError } = await supabase
                .from('quiz_questions')
                .insert(questionsToInsert);

            if (questionsError) throw questionsError;
            return quizId;
        } catch (error) {
            throw error;
        }
    }

    async saveAiGeneratedDraft(userId: string, quizData: QuizData) {
        try {
            const quizId = quizData.id || crypto.randomUUID();
            const draftPayload = {
                is_draft: true,
                draft_type: 'ai_generated',
                data: quizData,
            };

            const { data: quiz, error: quizError } = await supabase
                .from('quizzes')
                .upsert({
                    id: quizId,
                    title: quizData.title,
                    description: JSON.stringify(draftPayload),
                    content: JSON.stringify(quizData.questions),
                    summary_id: quizData.summary_id ?? null,
                    user_id: userId,
                    subject: 'ZANE AI',
                    level: 0,
                    semester: 1,
                    status: 'draft',
                    source_type: 'ai_generated_draft',
                    updated_at: new Date().toISOString(),
                })
                .select('id')
                .single();

            if (quizError) throw quizError;
            return quiz.id as string;
        } catch (error) {
            throw error;
        }
    }

    async syncLocalQuizzes(userId: string, localQuizzes: { data: QuizData; localId?: string }[]) {
        if (!userId || !localQuizzes.length) return { success: true, count: 0 };

        try {
            const results = await Promise.all(
                localQuizzes.map(async (local) => {
                    try {
                        const quizData = {
                            ...local.data,
                            id: local.localId?.startsWith('local_') ? crypto.randomUUID() : local.localId
                        };
                        await this.saveAiGeneratedDraft(userId, quizData);
                        return true;
                    } catch {
                        return false;
                    }
                })
            );

            const syncedCount = results.filter(Boolean).length;
            return { success: true, count: syncedCount };
        } catch (error) {
            throw error;
        }
    }

    async getAiGeneratedDraftsForUser(userId: string, limit = 20) {
        try {
            const { data, error } = await supabase
                .from('quizzes')
                .select('id, title, description, created_at')
                .eq('user_id', userId)
                .eq('status', 'draft')
                .eq('source_type', 'ai_generated_draft')
                .order('created_at', { ascending: false })
                .limit(limit);

            if (error) throw error;
            return data || [];
        } catch (error) {
            throw error;
        }
    }

    // Save a generated quiz to the database
    async saveQuiz(userId: string, quizData: QuizData, sourceType: string = 'ai_generated') {
        try {
            // 1. Create the quiz record
            const { data: quiz, error: quizError } = await supabase
                .from('quizzes')
                .insert({
                    title: quizData.title,
                    description: quizData.description,
                    summary_id: quizData.summary_id,
                    user_id: userId,
                    source_type: sourceType
                })
                .select()
                .single();

            if (quizError) throw quizError;

            // 2. Create the questions
            const questionsToInsert = quizData.questions.map((q, index) => ({
                quiz_id: quiz.id,
                question: q.question,
                options: q.options,
                correct_answer: q.correctAnswer,
                explanation: q.explanation,
                image_url: q.imageUrl,
                order_index: index
            }));

            const { error: questionsError } = await supabase
                .from('quiz_questions')
                .insert(questionsToInsert);

            if (questionsError) throw questionsError;

            return quiz.id;
        } catch (error) {
            throw error;
        }
    }

    // Fetch a quiz and its questions
    async getQuiz(quizId: string) {
        try {
            const { data: quiz, error: quizError } = await supabase
                .from('quizzes')
                .select('*')
                .eq('id', quizId)
                .single();

            if (quizError) throw quizError;

            const { data: questions, error: questionsError } = await supabase
                .from('quiz_questions')
                // Key-less column select (spec 040): the answer key never
                // reaches the client; grading is server-authoritative.
                .select('id, quiz_id, question, options, explanation, image_url, order_index')
                .eq('quiz_id', quizId)
                .order('order_index');

            if (questionsError) throw questionsError;

            return { quiz, questions };
        } catch (error) {
            throw error;
        }
    }

    // Resume path (mount): read-only fetch of the caller's active attempt +
    // its answers. Never inserts — row creation is the Start click's job
    // (#278: a mount-time insert anchored started_at to page load, leaking
    // start-screen dwell into time_taken_seconds).
    async resumeActiveAttempt(quizId: string, userId: string) {
        const { data: existingAttempt } = await supabase
            .from('quiz_attempts')
            .select('*')
            .eq('quiz_id', quizId)
            .eq('user_id', userId)
            .is('finished_at', null)
            .limit(1)
            .maybeSingle();

        if (!existingAttempt) return null;

        // Fetch existing answers for this attempt
        const { data: answers, error: answersError } = await supabase
            .from('quiz_answers')
            .select('*')
            .eq('attempt_id', existingAttempt.id);

        if (answersError) throw answersError;

        return { attempt: existingAttempt, answers: answers || [] };
    }

    // Start path (Start click, #278 H26): the server-side start_quiz_attempt
    // RPC is the single atomic entry point — it returns the caller's active
    // attempt or inserts one, and a concurrent start losing the unique-index
    // race adopts the winner's row (no check-then-insert window).
    async startOrResumeAttempt(quizId: string, _userId: string) {
        // Shared start_quiz_attempt RPC wrapper (masarx-shared/quiz):
        // jsonb return shaped as the quiz_attempts row; the caller reads
        // id/started_at. Ownership comes from auth.uid() inside the RPC —
        // _userId is kept only for call-site symmetry.
        return startOrResumeQuizAttempt<QuizAttemptRow>(supabase, quizId);
    }

    // Save a single answer
    async saveAnswer(attemptId: string, questionId: string, selectedOption: number, isCorrect: boolean) {
        try {
            const payload = {
                attempt_id: attemptId,
                question_id: questionId,
                selected_option: selectedOption,
                is_correct: isCorrect,
                created_at: new Date().toISOString()
            };

            // Upsert answer
            const { error: answerError } = await supabase
                .from('quiz_answers')
                .upsert(payload, { onConflict: 'attempt_id, question_id' });

            if (answerError) {
                throw answerError;
            }

        } catch (error) {
            throw error;
        }
    }

    // Finish a quiz attempt — grading is server-authoritative (spec 030):
    // the finish_quiz_attempt RPC re-grades every saved answer against
    // quiz_questions.correct_answer, overwrites the client-sent is_correct
    // flags, and returns the trusted score/total. The client's own
    // computation stays display-only until this resolves.
    async finishAttempt(
        attemptId: string,
        timeTakenSeconds?: number
    ): Promise<{
        score: number;
        totalQuestions: number;
        answers: Array<{
            question_id: string;
            selected_option: number;
            is_correct: boolean;
        }>;
    }> {
        const { data, error } = await supabase
            .rpc('finish_quiz_attempt', {
                p_attempt_id: attemptId,
                p_time_taken_seconds: timeTakenSeconds ?? null,
            });

        if (error) throw error;

        const result = (data ?? {}) as {
            score?: number;
            total_questions?: number;
            answers?: Array<{
                question_id: string;
                selected_option: number;
                is_correct: boolean;
            }>;
        };

        return {
            score: result.score ?? 0,
            totalQuestions: result.total_questions ?? 0,
            answers: result.answers ?? [],
        };
    }

    // Get user's quiz history
    async getUserAttempts(userId: string) {
        try {
            const { data, error } = await supabase
                .from('quiz_attempts')
                .select('*, quizzes(title)')
                .eq('user_id', userId)
                .order('created_at', { ascending: false });

            if (error) throw error;
            return data;
        } catch (error) {
            throw error;
        }
    }
    // #500 (spec 074): user-scoped reads behind the profile "My numbers"
    // section — quiz_attempts (own rows + quizzes(subject) embed),
    // user_progress (own rows) and one subject_lectures lecture-count read.
    // Existing RLS serves all three; no RPC, no migration.

    /** Finished + unfinished attempts of one student, mapped for the
     * masarx-shared/progress helpers (subject from the quizzes embed;
     * null when the quiz row is gone or has no subject). */
    async getMyAttempts(userId: string): Promise<AttemptInput[]> {
        const { data, error } = await supabase
            .from('quiz_attempts')
            .select(
                'id, quiz_id, score, total_questions, finished_at, created_at, quizzes(subject)',
            )
            .eq('user_id', userId)
            .order('created_at', { ascending: false });

        if (error) throw error;

        // PostgREST resolves the quiz_attempts -> quizzes FK as an object (or
        // null); the client's row typing is unshaped, so bridge via unknown.
        const rows = ((data ?? []) as unknown) as Array<{
            id: string;
            quiz_id: string | null;
            score: number;
            total_questions: number;
            finished_at: string | null;
            created_at: string;
            quizzes: { subject: string | null } | null;
        }>;

        return rows.map((row) => ({
            score: row.score,
            total_questions: row.total_questions,
            finished_at: row.finished_at,
            created_at: row.created_at,
            subject: row.quizzes?.subject ?? null,
        }));
    }

    /** The student's own user_progress content ids (#500 block 3 numerator). */
    async getMyProgressIds(userId: string): Promise<string[]> {
        const { data, error } = await supabase
            .from('user_progress')
            .select('content_id')
            .eq('user_id', userId);

        if (error) throw error;

        const rows = ((data ?? []) as unknown) as Array<{ content_id: string }>;
        return rows.map((row) => row.content_id);
    }

    /** Lecture counts per subject in ONE subject_lectures read — never a
     * per-subject loop (N+1, spec 074 §6). */
    async getSubjectLectureCounts(
        subjectNames: string[],
    ): Promise<Record<string, number>> {
        if (subjectNames.length === 0) return {};

        const { data, error } = await supabase
            .from('subject_lectures')
            .select('subject')
            .in('subject', subjectNames);

        if (error) throw error;

        const rows = ((data ?? []) as unknown) as Array<{ subject: string }>;
        return rows.reduce<Record<string, number>>((counts, row) => {
            counts[row.subject] = (counts[row.subject] ?? 0) + 1;
            return counts;
        }, {});
    }
}

export const quizService = new QuizService();
