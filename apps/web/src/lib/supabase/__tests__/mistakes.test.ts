import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StudentMistake } from "../mistakes";

type Row = StudentMistake & { deleted_at: string | null };

interface QuizWrongAnswerFixture {
  user_id: string;
  quiz_id: string;
  quiz_attempt_id: string;
  question_id: string;
  subject: string;
  quiz_title: string;
  question_text: string;
  question_options: string[];
  correct_answer: string;
  wrong_answer: string;
  explanation: string | null;
}

/**
 * Stateful in-memory PostgREST + RPC simulator for `student_mistakes`.
 * Mirrors the real PostgreSQL schema:
 *  - unique conflict target `(user_id, question_id) WHERE question_id IS NOT NULL`
 *  - `sync_quiz_mistakes` does `INSERT ... ON CONFLICT DO NOTHING`
 *  - hard `.delete()` removes the row (allowing re-insertion on next sync)
 *  - soft `.update({ deleted_at })` keeps the row so `ON CONFLICT DO NOTHING`
 *    skips it permanently while `.is("deleted_at", null)` hides it from listings.
 */
const state = vi.hoisted(() => {
  const rows: Row[] = [];
  const finishedWrongAnswers: QuizWrongAnswerFixture[] = [];
  let nextId = 1;
  let nextUpdateError: { message: string } | null = null;
  let deleteCalls = 0;

  type Predicate = (row: Row) => boolean;

  const makeBuilder = () => {
    let op: "select" | "insert" | "update" | "delete" = "select";
    let payload: Record<string, unknown> | null = null;
    const predicates: Predicate[] = [];
    let orderCol: keyof Row | null = null;
    let orderAsc = true;
    let wantSingle = false;

    const execute = (): { data: unknown; error: { message: string } | null } => {
      const matched = () => rows.filter((r) => predicates.every((fn) => fn(r)));

      if (op === "delete") {
        deleteCalls += 1;
        for (let i = rows.length - 1; i >= 0; i--) {
          if (predicates.every((fn) => fn(rows[i]))) {
            rows.splice(i, 1);
          }
        }
        return { data: null, error: null };
      }

      if (op === "update") {
        if (nextUpdateError) {
          const err = nextUpdateError;
          nextUpdateError = null;
          return { data: null, error: err };
        }
        for (const r of matched()) {
          Object.assign(r, payload);
        }
        return { data: null, error: null };
      }

      if (op === "insert" && payload) {
        const now = new Date().toISOString();
        const created: Row = {
          id: `manual-${nextId++}`,
          user_id: String(payload.user_id ?? "u1"),
          source: (payload.source as Row["source"]) ?? "manual",
          status: (payload.status as Row["status"]) ?? "needs_review",
          subject: (payload.subject as string | null) ?? null,
          quiz_title: null,
          question_text: String(payload.question_text ?? ""),
          question_options: (payload.question_options as string[] | null) ?? null,
          correct_answer: (payload.correct_answer as string | null) ?? null,
          wrong_answer: (payload.wrong_answer as string | null) ?? null,
          explanation: (payload.explanation as string | null) ?? null,
          note: (payload.note as string | null) ?? null,
          quiz_id: null,
          quiz_attempt_id: null,
          question_id: null,
          created_at: now,
          updated_at: now,
          mastered_at: null,
          deleted_at: null,
          consecutive_correct: 0,
          ai_explanation: null,
          ai_explained_at: null,
        };
        rows.push(created);
        return { data: wantSingle ? created : [created], error: null };
      }

      const result = [...matched()];
      if (orderCol) {
        const col = orderCol;
        result.sort((a, b) => {
          const av = String(a[col] ?? "");
          const bv = String(b[col] ?? "");
          return orderAsc ? av.localeCompare(bv) : bv.localeCompare(av);
        });
      }
      if (wantSingle) {
        if (result.length !== 1) {
          return { data: null, error: { message: "Row not found" } };
        }
        return { data: { ...result[0] }, error: null };
      }
      return { data: result.map((r) => ({ ...r })), error: null };
    };

    const builder = {
      select() {
        if (op !== "insert") op = "select";
        return builder;
      },
      insert(data: Record<string, unknown>) {
        op = "insert";
        payload = data;
        return builder;
      },
      update(data: Record<string, unknown>) {
        op = "update";
        payload = data;
        return builder;
      },
      delete() {
        op = "delete";
        return builder;
      },
      eq(column: keyof Row, value: unknown) {
        predicates.push((r) => r[column] === value);
        return builder;
      },
      is(column: keyof Row, value: null) {
        predicates.push((r) => (value === null ? r[column] === null : r[column] === value));
        return builder;
      },
      order(column: keyof Row, opts?: { ascending?: boolean }) {
        orderCol = column;
        orderAsc = opts?.ascending ?? true;
        return builder;
      },
      single() {
        wantSingle = true;
        return builder;
      },
      then(
        onFulfilled: (v: { data: unknown; error: { message: string } | null }) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(execute()).then(onFulfilled, onRejected);
      },
    };
    return builder;
  };

  const supabase = {
    from: (table: string) => {
      if (table !== "student_mistakes") {
        throw new Error(`Unexpected table: ${table}`);
      }
      return makeBuilder();
    },
    rpc: async (fn: string) => {
      if (fn !== "sync_quiz_mistakes") {
        throw new Error(`Unexpected rpc: ${fn}`);
      }
      let inserted = 0;
      const now = new Date().toISOString();
      for (const ans of finishedWrongAnswers) {
        // Matches student_mistakes_quiz_question_key ON (user_id, question_id) WHERE question_id IS NOT NULL
        const exists = rows.some(
          (r) => r.user_id === ans.user_id && r.question_id === ans.question_id,
        );
        if (exists) continue;
        rows.push({
          id: `quiz-mistake-${nextId++}`,
          user_id: ans.user_id,
          source: "quiz",
          status: "needs_review",
          subject: ans.subject,
          quiz_title: ans.quiz_title,
          question_text: ans.question_text,
          question_options: ans.question_options,
          correct_answer: ans.correct_answer,
          wrong_answer: ans.wrong_answer,
          explanation: ans.explanation,
          note: null,
          quiz_id: ans.quiz_id,
          quiz_attempt_id: ans.quiz_attempt_id,
          question_id: ans.question_id,
          created_at: now,
          updated_at: now,
          mastered_at: null,
          deleted_at: null,
          consecutive_correct: 0,
          ai_explanation: null,
          ai_explained_at: null,
        });
        inserted += 1;
      }
      return { data: inserted, error: null };
    },
  };

  return {
    rows,
    finishedWrongAnswers,
    supabase,
    failNextUpdate(message: string) {
      nextUpdateError = { message };
    },
    getDeleteCalls() {
      return deleteCalls;
    },
    reset() {
      rows.length = 0;
      finishedWrongAnswers.length = 0;
      nextId = 1;
      nextUpdateError = null;
      deleteCalls = 0;
    },
  };
});

vi.mock("@/lib/supabase", () => ({ supabase: state.supabase }));

import { MistakeService } from "../mistakes";

beforeEach(() => {
  state.reset();
});

describe("MistakeService — deletion persistence (#579)", () => {
  it("keeps a deleted quiz-sourced row absent after reload runs listWithSync()", async () => {
    state.finishedWrongAnswers.push(
      {
        user_id: "user-1",
        quiz_id: "quiz-1",
        quiz_attempt_id: "att-1",
        question_id: "q-deleted",
        subject: "Math",
        quiz_title: "Algebra 1",
        question_text: "What is 2 + 2?",
        question_options: ["3", "4", "5"],
        correct_answer: "4",
        wrong_answer: "3",
        explanation: "2 + 2 = 4",
      },
      {
        user_id: "user-1",
        quiz_id: "quiz-1",
        quiz_attempt_id: "att-1",
        question_id: "q-kept",
        subject: "Math",
        quiz_title: "Algebra 1",
        question_text: "What is 3 * 3?",
        question_options: ["6", "9", "12"],
        correct_answer: "9",
        wrong_answer: "6",
        explanation: "3 * 3 = 9",
      },
    );

    const service = new MistakeService();

    // Initial page load syncs both wrong answers into the bank
    const initial = await service.listWithSync();
    expect(initial).toHaveLength(2);
    const toDelete = initial.find((m) => m.question_id === "q-deleted");
    expect(toDelete).toBeDefined();

    // Student deletes one quiz-sourced mistake
    await service.remove(toDelete!.id);

    // Must soft-delete rather than hard-delete so sync's conflict target survives
    expect(state.getDeleteCalls()).toBe(0);
    const rawRow = state.rows.find((r) => r.id === toDelete!.id);
    expect(rawRow?.deleted_at).not.toBeNull();

    // Reload runs listWithSync() (sync_quiz_mistakes RPC + list)
    const afterReload = await service.listWithSync();
    expect(afterReload.map((m) => m.question_id)).toEqual(["q-kept"]);
    expect(afterReload.some((m) => m.id === toDelete!.id)).toBe(false);
    expect(afterReload.some((m) => m.question_id === "q-deleted")).toBe(false);
  });
});

describe("MistakeService — recordReviewResult", () => {
  it("increments consecutive_correct, promotes on 2nd correct, and leaves streak untouched on write failure", async () => {
    state.finishedWrongAnswers.push({
      user_id: "user-1",
      quiz_id: "quiz-1",
      quiz_attempt_id: "att-1",
      question_id: "q-1",
      subject: "Physics",
      quiz_title: "Mechanics",
      question_text: "F = ?",
      question_options: ["ma", "mv"],
      correct_answer: "ma",
      wrong_answer: "mv",
      explanation: null,
    });

    const service = new MistakeService();
    const [mistake] = await service.listWithSync();

    // Failed write leaves consecutive_correct at 0
    state.failNextUpdate("connection dropped");
    await expect(service.recordReviewResult(mistake.id, true)).rejects.toMatchObject({
      message: "connection dropped",
    });
    expect(state.rows[0].consecutive_correct).toBe(0);
    expect(state.rows[0].status).toBe("needs_review");

    // 1st successful correct -> streak 1, not yet mastered
    const first = await service.recordReviewResult(mistake.id, true);
    expect(first).toEqual({ mastered: false });
    expect(state.rows[0].consecutive_correct).toBe(1);
    expect(state.rows[0].status).toBe("needs_review");

    // Wrong answer resets streak to 0
    const wrong = await service.recordReviewResult(mistake.id, false);
    expect(wrong).toEqual({ mastered: false });
    expect(state.rows[0].consecutive_correct).toBe(0);

    // Two consecutive corrects graduate the mistake to mastered
    await service.recordReviewResult(mistake.id, true);
    const second = await service.recordReviewResult(mistake.id, true);
    expect(second).toEqual({ mastered: true });
    expect(state.rows[0].consecutive_correct).toBe(2);
    expect(state.rows[0].status).toBe("mastered");
    expect(state.rows[0].mastered_at).not.toBeNull();
  });
});
