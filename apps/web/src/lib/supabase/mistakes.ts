import { supabase } from "../supabase";

/**
 * Student mistakes bank ("أخطائي"). Rows come from two sources:
 *  - 'quiz'   — materialized server-side by the sync_quiz_mistakes RPC
 *               from finished quiz attempts (correct_answer is resolved
 *               inside the definer function; the answer key never reaches
 *               the client — spec 040 column grants stay intact).
 *  - 'manual' — student-entered mistakes for offline study.
 *
 * Lives under `src/lib/supabase/` because the browser-client import ratchet
 * (docs/ARCHITECTURE.md) keeps client creation inside the data layer.
 */

export type MistakeSource = "manual" | "quiz";
export type MistakeStatus = "needs_review" | "mastered";

export interface StudentMistake {
  id: string;
  user_id: string;
  source: MistakeSource;
  status: MistakeStatus;
  subject: string | null;
  quiz_title: string | null;
  question_text: string;
  question_options: string[] | null;
  correct_answer: string | null;
  wrong_answer: string | null;
  explanation: string | null;
  note: string | null;
  quiz_id: string | null;
  quiz_attempt_id: string | null;
  question_id: string | null;
  created_at: string;
  updated_at: string;
  mastered_at: string | null;
  deleted_at?: string | null;
  consecutive_correct: number;
  ai_explanation: string | null;
  ai_explained_at: string | null;
}

export interface NewManualMistake {
  subject?: string | null;
  question_text: string;
  question_options?: string[] | null;
  correct_answer?: string | null;
  wrong_answer?: string | null;
  explanation?: string | null;
  note?: string | null;
}

const MISTAKES_TABLE = "student_mistakes" as const;

export class MistakeService {
  /**
   * Pull wrong answers from finished quiz attempts into the bank, then
   * return the caller's active (non-deleted) list. Sync is idempotent (unique
   * index on user_id+question_id), and soft-deleted rows keep their conflict
   * target so deleted quiz mistakes never come back on reload.
   */
  async listWithSync(): Promise<StudentMistake[]> {
    const { error: syncError } = await supabase.rpc("sync_quiz_mistakes");
    if (syncError) throw syncError;
    return this.list();
  }

  async list(): Promise<StudentMistake[]> {
    const { data, error } = await supabase
      .from(MISTAKES_TABLE)
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });

    if (error) throw error;
    return (data as StudentMistake[]) || [];
  }

  async addManual(userId: string, input: NewManualMistake): Promise<StudentMistake> {
    const { data, error } = await supabase
      .from(MISTAKES_TABLE)
      .insert({
        user_id: userId,
        source: "manual",
        status: "needs_review",
        subject: input.subject?.trim() || null,
        question_text: input.question_text.trim(),
        question_options: input.question_options?.length
          ? input.question_options
          : null,
        correct_answer: input.correct_answer?.trim() || null,
        wrong_answer: input.wrong_answer?.trim() || null,
        explanation: input.explanation?.trim() || null,
        note: input.note?.trim() || null,
      })
      .select()
      .single();

    if (error) throw error;
    return data as StudentMistake;
  }

  async setStatus(id: string, status: MistakeStatus): Promise<void> {
    const { error } = await supabase
      .from(MISTAKES_TABLE)
      .update({
        status,
        mastered_at: status === "mastered" ? new Date().toISOString() : null,
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) throw error;
  }

  /**
   * Record one answer in the "اختبرني في أخطائي" review mode. Correct
   * answers grow `consecutive_correct`; the second consecutive correct
   * promotes the row to 'mastered' (mastered_at stamped). Wrong answers
   * reset the streak but never touch the status — only the review flow
   * graduates mistakes.
   */
  async recordReviewResult(
    id: string,
    correct: boolean,
  ): Promise<{ mastered: boolean }> {
    const { data: row, error: fetchError } = await supabase
      .from(MISTAKES_TABLE)
      .select("status, consecutive_correct")
      .eq("id", id)
      .is("deleted_at", null)
      .single();

    if (fetchError) throw fetchError;

    const streak = correct ? (row.consecutive_correct ?? 0) + 1 : 0;
    const mastered =
      correct && row.status !== "mastered" && streak >= 2;

    const { error } = await supabase
      .from(MISTAKES_TABLE)
      .update({
        consecutive_correct: streak,
        ...(mastered
          ? { status: "mastered", mastered_at: new Date().toISOString() }
          : {}),
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) throw error;
    return { mastered };
  }

  /** Cache a ZANE "اشرحلي ليه غلطت" explanation on the row. */
  async saveAiExplanation(id: string, explanation: string): Promise<void> {
    const { error } = await supabase
      .from(MISTAKES_TABLE)
      .update({
        ai_explanation: explanation,
        ai_explained_at: new Date().toISOString(),
      })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) throw error;
  }

  async updateNote(id: string, note: string | null): Promise<void> {
    const { error } = await supabase
      .from(MISTAKES_TABLE)
      .update({ note: note?.trim() || null })
      .eq("id", id)
      .is("deleted_at", null);

    if (error) throw error;
  }

  /**
   * Soft-delete a mistake by stamping `deleted_at`. Keeping the row in place
   * preserves the (user_id, question_id) conflict target so subsequent
   * `sync_quiz_mistakes` RPC runs do not re-materialize a deleted quiz mistake.
   */
  async remove(id: string): Promise<void> {
    const { error } = await supabase
      .from(MISTAKES_TABLE)
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id)
      .is("deleted_at", null);
    if (error) throw error;
  }
}

export const mistakeService = new MistakeService();
