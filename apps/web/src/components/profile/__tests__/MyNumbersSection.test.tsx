import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";
import type { AttemptInput } from "masarx-shared/progress";

/** The useMyNumbers payload shape (attempts as the shared helper input). */
type MyNumbersFixture = { attempts: AttemptInput[]; progressIds: string[] };

const { hookState } = vi.hoisted(() => ({
  hookState: {
    data: null as MyNumbersFixture | null,
    isLoading: false,
    isError: false,
    subjects: [] as Array<{
      subject_id: string;
      name: string;
      name_en: string | null;
      show_on_home: boolean;
      source: "cohort" | "added";
      tag: string | null;
    }>,
    subjectsLoading: false,
    lectureCounts: {} as Record<string, number>,
    lectureCountsLoading: false,
    lectureCountsError: false,
  },
}));

vi.mock("@/hooks/useMyNumbers", () => ({
  default: () => ({
    data: hookState.data,
    isLoading: hookState.isLoading,
    isError: hookState.isError,
  }),
}));
// #529: the tile reads the derived effective-subject list, not the raw
// level+semester catalog query.
vi.mock("@/hooks/useEffectiveSubjects", () => ({
  useEffectiveSubjects: () => ({
    subjects: hookState.subjects,
    loading: hookState.subjectsLoading,
    isError: false,
  }),
}));
vi.mock("@/hooks/useSubjectLectureCounts", () => ({
  default: () => ({
    data: hookState.lectureCounts,
    isLoading: hookState.lectureCountsLoading,
    isError: hookState.lectureCountsError,
  }),
}));
vi.mock("next-intl", () => nextIntlMockFactory());

import { MyNumbersSection } from "../MyNumbersSection";

const DAY_MS = 86_400_000;

function effectiveSubject(
  subject_id: string,
  name: string,
  overrides: Partial<{
    show_on_home: boolean;
    source: "cohort" | "added";
    tag: string | null;
  }> = {},
) {
  return {
    subject_id,
    name,
    name_en: name,
    show_on_home: true,
    source: "cohort" as const,
    tag: null,
    ...overrides,
  };
}

function fixtureData(): MyNumbersFixture {
  const now = Date.now();
  return {
    attempts: [
      {
        score: 8,
        total_questions: 10,
        finished_at: new Date(now - 2 * DAY_MS).toISOString(),
        created_at: new Date(now - 2 * DAY_MS).toISOString(),
        subject: "Math",
      },
      {
        score: 6,
        total_questions: 10,
        finished_at: new Date(now - 3 * DAY_MS).toISOString(),
        created_at: new Date(now - 3 * DAY_MS).toISOString(),
        subject: "Math",
      },
      {
        score: 9,
        total_questions: 10,
        finished_at: new Date(now - 10 * DAY_MS).toISOString(),
        created_at: new Date(now - 10 * DAY_MS).toISOString(),
        subject: "Science",
      },
      {
        score: 0,
        total_questions: 10,
        finished_at: null,
        created_at: new Date(now - 1 * DAY_MS).toISOString(),
        subject: "Math",
      },
    ],
    progressIds: ["i-1", "i-2", "i-3"],
  };
}

beforeEach(() => {
  setMockIntlLocale("en");
  hookState.data = fixtureData();
  hookState.isLoading = false;
  hookState.isError = false;
  hookState.subjects = [
    effectiveSubject("s-1", "Math"),
    effectiveSubject("s-2", "Science"),
    effectiveSubject("s-3", "History"),
    effectiveSubject("s-4", "Art"),
  ];
  hookState.lectureCounts = { Math: 10, Science: 2 };
  hookState.subjectsLoading = false;
  hookState.lectureCountsLoading = false;
  hookState.lectureCountsError = false;
});

describe("MyNumbersSection (#500, spec 074)", () => {
  it("renders the heading and the exam stats from the fixture", () => {
    render(<MyNumbersSection />);
    expect(screen.getByText("profile.myNumbers.heading")).toBeInTheDocument();
    // finished = 3; average = round((80 + 60 + 90) / 3) = 77; best = 90.
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("77%")).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument();
    expect(screen.getByText("profile.myNumbers.examsFinished")).toBeInTheDocument();
    expect(screen.getByText("profile.myNumbers.averageScore")).toBeInTheDocument();
    expect(screen.getByText("profile.myNumbers.bestScore")).toBeInTheDocument();
  });

  it("shows subjects attempted against the level+semester catalog", () => {
    render(<MyNumbersSection />);
    // distinct attempted subjects = Math + Science = 2; catalog = 4.
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(
      screen.getByText('profile.myNumbers.subjectsThisTerm {"count":4}'),
    ).toBeInTheDocument();
  });

  it("scopes the subjects tile to the term catalog and keeps out-of-term subjects visible (#516)", () => {
    hookState.subjects = [
      effectiveSubject("s-1", "Math"),
      effectiveSubject("s-3", "History"),
      effectiveSubject("s-4", "Art"),
    ];
    render(<MyNumbersSection />);
    // Attempted = Math + Science; only Math is in this term's catalog.
    expect(screen.getByText("1")).toBeInTheDocument();
    expect(
      screen.getByText(
        'profile.myNumbers.subjectsThisTerm {"count":3} · profile.myNumbers.subjectsOutsideTerm {"count":1}',
      ),
    ).toBeInTheDocument();
    // Every finished attempt still counts in Exams, catalog subject or not.
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("77%")).toBeInTheDocument();
  });

  it("waits for the catalog read instead of reporting 0 in-term with everything outside (#521)", () => {
    hookState.subjectsLoading = true;
    render(<MyNumbersSection />);
    // A pending catalog has no subject names yet, so an ungated tile would
    // read 0 in-term with every attempted subject pushed into the
    // outside-this-term hint. It dashes instead, and shows no hint.
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
    // The exam tiles do not depend on the catalog.
    expect(screen.getByText("77%")).toBeInTheDocument();
  });

  it("dashes the subjects tile when the catalog settles empty (#521)", () => {
    hookState.subjects = [];
    render(<MyNumbersSection />);
    // A student with a declared term always has a catalog, so an empty one
    // means the read failed: dash rather than "0 of 0 this term".
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
  });

  it("counts the rows the effective-subject read returns, adds included (#529)", () => {
    // The tile's denominator IS the view's row count: two cohort subjects plus
    // one the student added for this term, minus none hidden.
    hookState.subjects = [
      effectiveSubject("s-1", "Math"),
      effectiveSubject("s-2", "Science"),
      effectiveSubject("s-9", "Summer course", {
        source: "added",
        tag: "summer",
      }),
    ];
    render(<MyNumbersSection />);
    // Attempted = Math + Science, both in the list.
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(
      screen.getByText('profile.myNumbers.subjectsThisTerm {"count":3}'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
  });

  it("shows the material percentage with both counts visible", () => {
    render(<MyNumbersSection />);
    // 3 items completed / 12 lectures available = 25%.
    expect(screen.getByText("25%")).toBeInTheDocument();
    expect(
      screen.getByText(
        'profile.myNumbers.itemsCompleted {"count":3} · profile.myNumbers.lecturesAvailable {"count":12}',
      ),
    ).toBeInTheDocument();
  });

  it("renders the four-week trend buckets oldest-first", () => {
    render(<MyNumbersSection />);
    for (const key of ["week3", "week2", "week1", "week0"]) {
      expect(screen.getByText("profile.myNumbers." + key)).toBeInTheDocument();
    }
    // Attempts per bucket: weeksAgo 1 (10d ago) = 1; weeksAgo 0 (1-3d) = 3.
    expect(
      screen.getByText('profile.myNumbers.attemptsCount {"count":3}'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('profile.myNumbers.attemptsCount {"count":1}'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('profile.myNumbers.averagePercent {"percent":70}'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('profile.myNumbers.averagePercent {"percent":90}'),
    ).toBeInTheDocument();
  });

  it("renders a dash for an empty week, not the profile form's fallback (#517)", () => {
    render(<MyNumbersSection />);
    // weeksAgo 2 and 3 hold no attempts in the fixture: their average slots
    // show the section dash, not the generic notSpecified copy.
    expect(screen.queryByText("profile.notSpecified")).toBeNull();
    expect(screen.getAllByText("—")).toHaveLength(2);
  });

  it("shows the honest empty state when there are no attempts and no progress", () => {
    hookState.data = { attempts: [], progressIds: [] };
    render(<MyNumbersSection />);
    expect(screen.getByText("profile.myNumbers.noData")).toBeInTheDocument();
    expect(screen.queryByText("profile.myNumbers.examsFinished")).toBeNull();
  });

  it("renders em-dash placeholders while data is loading", () => {
    hookState.isLoading = true;
    render(<MyNumbersSection />);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("profile.myNumbers.noData")).toBeNull();
  });

  it("renders em-dash placeholders on error", () => {
    hookState.isError = true;
    render(<MyNumbersSection />);
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("keeps the exam tiles live while lecture counts are still loading (#518)", () => {
    hookState.lectureCountsLoading = true;
    render(<MyNumbersSection />);
    // The attempts read is settled, so the exam tiles keep their values.
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("77%")).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument();
    // The material tile needs the denominator, so it dashes.
    expect(screen.queryByText("25%")).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("renders exam and subjects tiles when only the lecture-count read fails (#518)", () => {
    hookState.lectureCountsError = true;
    render(<MyNumbersSection />);
    // Exam and subjects tiles render from the attempts query alone.
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("77%")).toBeInTheDocument();
    expect(screen.getByText("90%")).toBeInTheDocument();
    // The material percentage dashes while its completed count stays visible
    // and the unavailable lectures hint is omitted.
    expect(screen.queryByText("25%")).toBeNull();
    expect(
      screen.getByText('profile.myNumbers.itemsCompleted {"count":3}'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(
        'profile.myNumbers.itemsCompleted {"count":3} · profile.myNumbers.lecturesAvailable {"count":12}',
      ),
    ).toBeNull();
  });

  it("blanks the attempt-side tiles when the attempts read fails (#518)", () => {
    hookState.isError = true;
    render(<MyNumbersSection />);
    expect(screen.queryByText("77%")).toBeNull();
    expect(screen.queryByText("90%")).toBeNull();
    expect(screen.queryByText("25%")).toBeNull();
    expect(screen.getAllByText("—").length).toBeGreaterThan(0);
  });

  it("renders under the ar locale without crashing (RTL inherits the page dir)", () => {
    setMockIntlLocale("ar");
    render(<MyNumbersSection />);
    expect(screen.getByText("profile.myNumbers.heading")).toBeInTheDocument();
    expect(screen.getByText("profile.myNumbers.week3")).toBeInTheDocument();
    expect(screen.getByText("profile.myNumbers.week0")).toBeInTheDocument();
  });
});
