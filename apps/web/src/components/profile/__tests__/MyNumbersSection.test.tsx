import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";
import type { AttemptInput } from "masarx-shared/progress";

/** The useMyNumbers payload shape (attempts as the shared helper input). */
type MyNumbersFixture = { attempts: AttemptInput[]; progressIds: string[] };

const { hookState } = vi.hoisted(() => ({
  hookState: {
    data: null as MyNumbersFixture | null,
    isLoading: false,
    isError: false,
    subjects: [] as Array<{ id: string; name: string }>,
    subjectsLoading: false,
    subjectsError: false,
    academic: { level: 1 as number | null, semester: 1 as number | null },
    academicLoading: false,
    academicFetchFailed: false,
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
vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: () => ({
    subjects: hookState.subjects,
    loading: hookState.subjectsLoading,
    // #531: the tile reads the catalog query's own error.
    isError: hookState.subjectsError,
  }),
}));
vi.mock("@/hooks/useUserAcademic", () => ({
  useUserAcademic: () => ({
    academic: hookState.academic,
    loading: hookState.academicLoading,
    // #531 follow-up: the tile reads the academic read's own failure.
    fetchFailed: hookState.academicFetchFailed,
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

/** The subjects tile itself — the tile container holding its label — so a
 *  value/dash assertion cannot accidentally match another tile. */
function subjectsTile(): ReturnType<typeof within> {
  const label = screen.getByText("profile.myNumbers.subjectsCovered");
  return within(label.parentElement as HTMLElement);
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
    { id: "s-1", name: "Math" },
    { id: "s-2", name: "Science" },
    { id: "s-3", name: "History" },
    { id: "s-4", name: "Art" },
  ];
  hookState.lectureCounts = { Math: 10, Science: 2 };
  hookState.subjectsLoading = false;
  hookState.subjectsError = false;
  hookState.academic = { level: 1, semester: 1 };
  hookState.academicLoading = false;
  hookState.academicFetchFailed = false;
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
      { id: "s-1", name: "Math" },
      { id: "s-3", name: "History" },
      { id: "s-4", name: "Art" },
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
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
    // The exam tiles do not depend on the catalog.
    expect(screen.getByText("77%")).toBeInTheDocument();
  });

  it("dashes the subjects tile when a declared term settles an empty catalog (#521)", () => {
    hookState.subjects = [];
    render(<MyNumbersSection />);
    // A declared term that reads back empty is not "no term declared": the
    // tile dashes rather than reporting "0 of 0 this term" or naming a
    // missing term the student has declared.
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
    expect(
      screen.queryByText("profile.myNumbers.noTermDeclared"),
    ).toBeNull();
  });

  // #531 — the three catalog shapes the tile must tell apart. The catalog
  // hook is mocked, so each shape is pinned rather than inferred from [].
  it("dashes the subjects tile with no hints when the catalog read fails (#531)", () => {
    hookState.subjects = [];
    hookState.subjectsError = true;
    hookState.academic = { level: 1, semester: 1 };
    render(<MyNumbersSection />);
    // A failed read knows neither the term nor its catalog: dash, and no
    // in-term / outside-term hint (nor a "no term declared" claim).
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
    expect(
      screen.queryByText("profile.myNumbers.noTermDeclared"),
    ).toBeNull();
    // The failure is catalog-scoped: the exam tiles stay live.
    expect(screen.getByText("77%")).toBeInTheDocument();
  });

  it("dashes on a failed catalog read even when a stale catalog is cached (#531)", () => {
    hookState.subjects = [
      { id: "s-1", name: "Math" },
      { id: "s-2", name: "Science" },
    ];
    hookState.subjectsError = true;
    render(<MyNumbersSection />);
    // A refetch failure invalidates the cached catalog's term counts too.
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
  });

  it("dashes the subjects tile with no hints when the academic profile read fails (#531)", () => {
    hookState.subjects = [];
    // A failed profiles read leaves the academic defaults (nulls) in place.
    hookState.academic = { level: null, semester: null };
    hookState.academicFetchFailed = true;
    render(<MyNumbersSection />);
    // Unknown term is not "no term declared": dash with no term hint.
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(
      screen.queryByText("profile.myNumbers.noTermDeclared"),
    ).toBeNull();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
    // The academic failure is scoped to the subjects tile: exams stay live.
    expect(screen.getByText("77%")).toBeInTheDocument();
  });

  it("dashes on a failed academic read even when cached level and semester remain (#531)", () => {
    hookState.subjects = [
      { id: "s-1", name: "Math" },
      { id: "s-2", name: "Science" },
    ];
    hookState.academic = { level: 1, semester: 1 };
    hookState.academicFetchFailed = true;
    render(<MyNumbersSection />);
    // A refetch failure invalidates the stale academic term "declaration".
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
  });

  it("states that no term is declared for a settled read without level or semester (#531)", () => {
    hookState.subjects = [];
    hookState.academic = { level: null, semester: null };
    hookState.academicFetchFailed = false;
    render(<MyNumbersSection />);
    // Not a bare dash and not a 0 count: the tile names the missing state.
    const tile = subjectsTile();
    expect(
      tile.getByText("profile.myNumbers.noTermDeclared"),
    ).toBeInTheDocument();
    expect(tile.queryByText("0")).toBeNull();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
    expect(screen.queryByText(/subjectsOutsideTerm/)).toBeNull();
  });

  it("states that no term is declared when only one of level or semester is set (#531)", () => {
    hookState.subjects = [];
    hookState.academic = { level: 1, semester: null };
    render(<MyNumbersSection />);
    expect(
      subjectsTile().getByText("profile.myNumbers.noTermDeclared"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/subjectsThisTerm/)).toBeNull();
  });

  it("dashes without naming a missing term while the academic profile loads (#531)", () => {
    hookState.subjects = [];
    hookState.academic = { level: null, semester: null };
    hookState.academicLoading = true;
    render(<MyNumbersSection />);
    // The profile's default (nulls) is not a declaration yet — do not flash
    // the "no term declared" state before the read settles.
    expect(subjectsTile().getByText("—")).toBeInTheDocument();
    expect(
      screen.queryByText("profile.myNumbers.noTermDeclared"),
    ).toBeNull();
  });

  it("keeps the term-scoped count for a declared term with a working catalog (#521, #531)", () => {
    hookState.subjects = [
      { id: "s-1", name: "Math" },
      { id: "s-3", name: "History" },
    ];
    hookState.academic = { level: 2, semester: 3 };
    render(<MyNumbersSection />);
    expect(subjectsTile().getByText("1")).toBeInTheDocument();
    expect(
      subjectsTile().getByText(
        'profile.myNumbers.subjectsThisTerm {"count":2} · profile.myNumbers.subjectsOutsideTerm {"count":1}',
      ),
    ).toBeInTheDocument();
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
