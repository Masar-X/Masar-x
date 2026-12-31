// @vitest-environment jsdom
// Spec 068 (#437) — saveQuiz subject/lecture anchoring.
// The chain mock records the exact insert/update payloads so the tests can
// pin the columns every future exam row must carry.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const { chain } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return { chain: createSupabaseMock({ data: [], error: null }) };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));

import { useQuizzesData } from "../useQuizzesData";
import { queryCache } from "@/lib/queryCache";
import type { QuizFormData } from "../../_types";
import type { Quiz } from "@/types/database";

const SUBJECT_AR = "التركيبات المنفصلة";

const formData = (over: Partial<QuizFormData> = {}): QuizFormData => ({
  title: "Midterm 2021",
  durationMinutes: "",
  year: "Level 2",
  semester: "1",
  department: "CS",
  subject: SUBJECT_AR,
  subjectId: "sub-uuid-1",
  lectureId: "lec-uuid-1",
  summaryId: "",
  description: "desc",
  questions: [
    {
      question: "Q1",
      options: ["a", "b"],
      correctAnswer: 0,
      explanation: "",
      type: "multiple-choice",
      imageUrl: "",
    },
  ],
  ...over,
});

const renderData = () =>
  renderHook(() =>
    useQuizzesData({
      isAdmin: true,
      summarySubject: "",
      summaryDepartment: "",
    }),
  );

beforeEach(() => {
  vi.clearAllMocks();
  chain.calls.length = 0;
  chain.resetResponses();
  queryCache.invalidate("quizzes_all_admin_true");
});

describe("quizzes read error state (#574)", () => {
  it("reports a failed read as isError instead of a settled empty list", async () => {
    chain.respondWith(
      { data: null, error: { message: "boom" } },
      { table: "quizzes", method: "order" },
    );
    const { result } = renderData();
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.isError).toBe(true);
  });
});

describe("saveQuiz anchoring (spec 068)", () => {
  it("inserts the subject name, subject_id and lecture_id on create", async () => {
    chain.respondWith(
      { data: { id: "q1", title: "Midterm 2021" }, error: null },
      { table: "quizzes", method: "single" },
    );
    chain.respondWith(
      { data: [], error: null },
      { table: "quiz_questions", method: "insert" },
    );

    const { result } = renderData();
    await result.current.saveQuiz({
      userId: "u1",
      formData: formData(),
      editingQuiz: null,
    });

    const insert = chain.calls.find(
      (c) => c.table === "quizzes" && c.method === "insert",
    );
    expect(insert).toBeDefined();
    const payload = insert!.args[0] as Record<string, unknown>;
    expect(payload.subject).toBe(SUBJECT_AR);
    expect(payload.subject_id).toBe("sub-uuid-1");
    expect(payload.lecture_id).toBe("lec-uuid-1");
    // The description envelope keeps carrying the subject for the filters.
    const envelope = JSON.parse(payload.description as string);
    expect(envelope.subject).toBe(SUBJECT_AR);
  });

  it("writes the same anchoring on update", async () => {
    chain.respondWith(
      { data: [], error: null },
      { table: "quizzes", method: "update" },
    );

    const { result } = renderData();
    await result.current.saveQuiz({
      userId: "u1",
      formData: formData(),
      editingQuiz: { id: "q1" } as unknown as Quiz,
    });

    const update = chain.calls.find(
      (c) => c.table === "quizzes" && c.method === "update",
    );
    expect(update).toBeDefined();
    const payload = update!.args[0] as Record<string, unknown>;
    expect(payload.subject).toBe(SUBJECT_AR);
    expect(payload.subject_id).toBe("sub-uuid-1");
    expect(payload.lecture_id).toBe("lec-uuid-1");
  });

  it("clears the linkage fields when the form carries none", async () => {
    chain.respondWith(
      { data: { id: "q2" }, error: null },
      { table: "quizzes", method: "single" },
    );
    chain.respondWith(
      { data: [], error: null },
      { table: "quiz_questions", method: "insert" },
    );

    const { result } = renderData();
    await result.current.saveQuiz({
      userId: "u1",
      formData: formData({ subjectId: "", lectureId: "" }),
      editingQuiz: null,
    });

    const payload = chain.calls.find(
      (c) => c.table === "quizzes" && c.method === "insert",
    )!.args[0] as Record<string, unknown>;
    expect(payload.subject_id).toBeNull();
    expect(payload.lecture_id).toBeNull();
  });
});