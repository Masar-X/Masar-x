// @vitest-environment jsdom
// #541 — the guest-only subject allowlist on the quizzes dashboard was
// removed: guests must see every approved quiz, including quizzes whose
// subject text falls outside the viewer's level/semester-scoped subjects
// list (the lecture pages already counted those exams, so /quizzes showed
// "Total exams 0" while other surfaces said otherwise).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

vi.mock("@/hooks/useSubjects", () => ({
  // Only the year-filter dropdown consumes this — the list tests never
  // activate a year filter.
  useSubjects: () => ({ subjects: [] }),
}));

import { useQuizzesFilters } from "../useQuizzesFilters";
import type { Quiz } from "@/types/database";

// Partial row — the filter only reads subject/department/year/semester
// (columns or description JSON), title and the search fields.
const quiz = (over: Partial<Record<string, unknown>>) =>
  ({
    id: "11111111-1111-1111-1111-111111111111",
    user_id: "22222222-2222-2222-2222-222222222222",
    title: "امتحان الكسور الجزئية",
    description: "{}",
    status: "approved",
    ...over,
  }) as unknown as Quiz;

const OUT_OF_SCOPE_SUBJECT = "الكسور الجزئية";

const baseArgs = {
  // The viewer's own scoped subjects list — deliberately does NOT contain
  // the quiz's subject (guest fallback is level 1 + show_on_home).
  allSubjects: [{ name: "مادة أخرى" }],
  subjectsLoading: false,
  academicLevels: [],
  getDepartmentsForLevelName: () => [] as { name: string }[],
};

const renderFilters = (quizzes: Quiz[]) =>
  renderHook(() => useQuizzesFilters({ quizzes, ...baseArgs }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useQuizzesFilters guest listing (#541)", () => {
  it("lists quizzes whose subject is outside the subjects scope", () => {
    const { result } = renderFilters([
      quiz({ subject: OUT_OF_SCOPE_SUBJECT }),
    ]);

    expect(result.current.filteredQuizzes).toHaveLength(1);
    expect(result.current.filteredQuizzes[0].title).toBe(
      "امتحان الكسور الجزئية",
    );
  });

  it("keeps subject-less quizzes listed", () => {
    const { result } = renderFilters([quiz({ subject: null })]);

    expect(result.current.filteredQuizzes).toHaveLength(1);
  });

  it("still applies the search filter over the full list", () => {
    const { result } = renderFilters([
      quiz({ subject: OUT_OF_SCOPE_SUBJECT, title: "امتحان الكسور الجزئية" }),
      quiz({
        id: "33333333-3333-3333-3333-333333333333",
        subject: OUT_OF_SCOPE_SUBJECT,
        title: "امتحان التفاضل",
      }),
    ]);

    act(() => result.current.setFilters((f) => ({ ...f, search: "الكسور" })));
    expect(result.current.filteredQuizzes).toHaveLength(1);
    expect(result.current.filteredQuizzes[0].title).toBe(
      "امتحان الكسور الجزئية",
    );
  });
});
