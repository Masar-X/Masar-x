// @vitest-environment jsdom
// #541 — the guest-only subject allowlist on the quizzes dashboard was
// removed: guests must see every approved quiz, including quizzes whose
// subject text falls outside the viewer's level/semester-scoped subjects
// list (the lecture pages already counted those exams, so /quizzes showed
// "Total exams 0" while other surfaces said otherwise).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { useSubjects } from "@/hooks/useSubjects";

type UseSubjectsArgs = Parameters<typeof useSubjects>[0];
const mockUseSubjects = vi.fn<
  (args?: UseSubjectsArgs) => { subjects: { name: string }[] }
>(() => ({ subjects: [] }));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: (args?: UseSubjectsArgs) => mockUseSubjects(args),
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

type AcademicLevelFixture = Parameters<
  typeof useQuizzesFilters
>[0]["academicLevels"][number] & {
  level_number?: number | string | null;
};

type FilterArgs = Omit<
  Parameters<typeof useQuizzesFilters>[0],
  "quizzes" | "academicLevels"
> & {
  academicLevels: AcademicLevelFixture[];
};

const baseArgs: FilterArgs = {
  // The viewer's own scoped subjects list — deliberately does NOT contain
  // the quiz's subject (guest fallback is level 1 + show_on_home).
  allSubjects: [{ name: "مادة أخرى" }],
  subjectsLoading: false,
  academicLevels: [],
  getDepartmentsForLevelName: () => [],
};

const renderFilters = (
  quizzes: Quiz[],
  overrides: Partial<FilterArgs> = {},
) => renderHook(() => useQuizzesFilters({ quizzes, ...baseArgs, ...overrides }));

beforeEach(() => {
  vi.clearAllMocks();
  mockUseSubjects.mockReturnValue({ subjects: [] });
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

describe("useQuizzesFilters metadata, facets, and options", () => {
  it("parses metadata from column fields and description JSON safely", () => {
    const { result } = renderFilters([
      quiz({
        id: "a",
        subject: "رياضة",
        department: "علوم حاسب",
        year: "الفرقة الأولى",
        description: JSON.stringify({
          subject: "تجاهل",
          department: "تجاهل",
          year: "تجاهل",
          semester: 1,
          description: "ملاحظة إضافية",
        }),
      }),
      quiz({
        id: "b",
        description: JSON.stringify({
          subject: "فيزياء",
          department: "نظم",
          year: "الفرقة الثانية",
          semester: "2",
        }),
      }),
      quiz({
        id: "c",
        description: JSON.stringify({
          semester: 3,
          year: "2025",
        }),
      }),
      quiz({
        id: "d",
        description: JSON.stringify({ semester: null }),
      }),
      quiz({
        id: "e",
        description: "null",
      }),
      quiz({
        id: "f",
        title: null,
        description: null,
      }),
    ]);

    expect(result.current.quizzesWithMeta[0].meta).toEqual({
      subject: "رياضة",
      department: "علوم حاسب",
      year: "الفرقة الأولى",
      semester: "1",
      descriptionText: "ملاحظة إضافية",
    });
    expect(result.current.quizzesWithMeta[1].meta).toEqual({
      subject: "فيزياء",
      department: "نظم",
      year: "الفرقة الثانية",
      semester: "2",
      descriptionText: "",
    });
    expect(result.current.quizzesWithMeta[2].meta.semester).toBe("");
    expect(result.current.quizzesWithMeta[3].meta.semester).toBe("");
    expect(result.current.quizzesWithMeta[4].meta.subject).toBe("");
    expect(result.current.quizzesWithMeta[5].meta.descriptionText).toBe("");
  });

  it("filters by subject, department, year, semester, and description search", () => {
    const quizzes = [
      quiz({
        id: "1",
        title: "أول",
        subject: "رياضة",
        department: "علوم",
        year: "الفرقة الأولى",
        description: JSON.stringify({
          semester: 1,
          description: "تفاضل متقدم",
        }),
      }),
      quiz({
        id: "2",
        title: "ثاني",
        subject: "فيزياء",
        department: "نظم",
        year: "الفرقة الثانية",
        description: JSON.stringify({
          semester: 2,
          description: "كهربية",
        }),
      }),
      quiz({
        id: "3",
        title: null,
        description: null,
      }),
    ];

    const { result } = renderFilters(quizzes);

    act(() => result.current.setFilters((f) => ({ ...f, subject: "رياضة" })));
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["1"]);

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        subject: "",
        department: "نظم",
      })),
    );
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["2"]);

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        department: "",
        year: "الفرقة الأولى",
      })),
    );
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["1"]);

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        year: "",
        semester: "2",
      })),
    );
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["2"]);

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        semester: "",
        search: "تفاضل متقدم",
      })),
    );
    expect(result.current.filteredQuizzes.map((q) => q.id)).toEqual(["1"]);

    act(() => result.current.setFilters((f) => ({ ...f, search: "لا يوجد" })));
    expect(result.current.filteredQuizzes).toHaveLength(0);
  });

  it("derives sorted filter options while subjects are loading", () => {
    const { result } = renderFilters(
      [
        quiz({
          id: "1",
          subject: "ب",
          year: "الفرقة الثانية",
          department: "علوم",
          description: JSON.stringify({ semester: 1 }),
        }),
        quiz({
          id: "2",
          subject: "أ",
          year: "123",
          department: "نظم",
          description: JSON.stringify({ semester: 2 }),
        }),
      ],
      { subjectsLoading: true },
    );

    expect(result.current.filterOptions.subjects).toEqual(["أ", "ب"]);
    expect(result.current.filterOptions.years).toEqual(["الفرقة الثانية"]);
    expect(result.current.filterOptions.departments).toEqual([]);
    expect(result.current.filterOptions.semesters).toEqual(["1", "2"]);
  });

  it("scopes subjects, departments, and semesters when year is selected", () => {
    mockUseSubjects.mockReturnValue({
      subjects: [{ name: "ب" }, { name: "أ" }],
    });
    const getDepartmentsForLevelName = vi.fn(() => [{ name: "علوم حاسب" }]);

    const { result } = renderFilters(
      [
        quiz({
          id: "1",
          year: "الفرقة الأولى",
          description: JSON.stringify({ semester: 1 }),
        }),
      ],
      {
        academicLevels: [
          { name: "الفرقة الأولى", level_number: 1 },
          { name: "الفرقة الثانية", level_number: "2" },
          { name: null },
        ],
        getDepartmentsForLevelName,
      },
    );

    expect(result.current.filterOptions.years).toEqual([
      "الفرقة الأولى",
      "الفرقة الثانية",
    ]);

    act(() =>
      result.current.setFilters((f) => ({ ...f, year: "الفرقة الأولى" })),
    );
    expect(mockUseSubjects).toHaveBeenLastCalledWith({
      level: 1,
      semester: null,
    });
    expect(result.current.filterOptions.subjects).toEqual(["أ", "ب"]);
    expect(result.current.filterOptions.departments).toEqual(["علوم حاسب"]);
    expect(result.current.filterOptions.semesters).toEqual(["1"]);

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        year: "الفرقة الثانية",
        semester: "2",
      })),
    );
    expect(mockUseSubjects).toHaveBeenLastCalledWith({
      level: null,
      semester: 2,
    });

    act(() =>
      result.current.setFilters((f) => ({
        ...f,
        year: "غير موجود",
        semester: "abc",
      })),
    );
    expect(mockUseSubjects).toHaveBeenLastCalledWith({
      level: null,
      semester: null,
    });
  });

  it("keeps both semester options when year is set and quizzes have no semesters", () => {
    const { result } = renderFilters([quiz({ id: "1", description: "{}" })]);

    act(() =>
      result.current.setFilters((f) => ({ ...f, year: "الفرقة الأولى" })),
    );
    expect(result.current.filterOptions.semesters).toEqual(["1", "2"]);
  });

  it("falls back to sorted allSubjects when year is not set", () => {
    const { result } = renderFilters([quiz({ id: "1" })], {
      allSubjects: [{ name: "ي" }, { name: "أ" }],
    });

    expect(result.current.filterOptions.subjects).toEqual(["أ", "ي"]);
  });
});
