import { describe, expect, it } from "vitest";

import {
  academicYearOf,
  completionRatio,
  distinctSubjects,
  splitSubjectsByTerm,
  summarizeAttempts,
  weeklyTrend,
  type AttemptInput,
} from "../index";

function attempt(overrides: Partial<AttemptInput> = {}): AttemptInput {
  return {
    score: 0,
    total_questions: 10,
    finished_at: null,
    created_at: "2026-12-16T12:00:00Z",
    subject: null,
    ...overrides,
  };
}

describe("academicYearOf", () => {
  it("keeps the calendar year from September onward", () => {
    expect(academicYearOf(new Date("2026-09-01T00:00:00Z"))).toBe(2026);
    expect(academicYearOf(new Date("2026-12-27T00:00:00Z"))).toBe(2026);
  });

  it("counts January to August as the academic year that began the previous September", () => {
    expect(academicYearOf(new Date("2026-01-15T00:00:00Z"))).toBe(2025);
    expect(academicYearOf(new Date("2026-08-31T00:00:00Z"))).toBe(2025);
  });
});

describe("summarizeAttempts", () => {
  it("returns zeros and nulls for no attempts", () => {
    expect(summarizeAttempts([])).toEqual({
      finishedCount: 0,
      averagePercent: null,
      bestPercent: null,
    });
  });

  it("counts only finished attempts as finished", () => {
    const summary = summarizeAttempts([
      attempt({ finished_at: "2026-12-16T10:00:00Z", score: 8 }),
      attempt({ score: 9 }),
    ]);
    expect(summary.finishedCount).toBe(1);
    expect(summary.averagePercent).toBe(80);
    expect(summary.bestPercent).toBe(80);
  });

  it("excludes attempts without a scorable total from average and best", () => {
    const summary = summarizeAttempts([
      attempt({
        finished_at: "2026-12-16T10:00:00Z",
        score: 0,
        total_questions: 0,
      }),
    ]);
    expect(summary.finishedCount).toBe(1);
    expect(summary.averagePercent).toBeNull();
    expect(summary.bestPercent).toBeNull();
  });

  it("averages and maximizes over finished attempts", () => {
    const summary = summarizeAttempts([
      attempt({ finished_at: "a", score: 8, total_questions: 10 }), // 80
      attempt({ finished_at: "b", score: 15, total_questions: 20 }), // 75
      attempt({ finished_at: "c", score: 9, total_questions: 10 }), // 90
      attempt({ score: 1 }), // unfinished start — no score yet, ignored
    ]);
    expect(summary.finishedCount).toBe(3);
    expect(summary.averagePercent).toBe(82); // round((80 + 75 + 90) / 3)
    expect(summary.bestPercent).toBe(90);
  });

  it("rounds percents to whole numbers", () => {
    const summary = summarizeAttempts([
      attempt({ finished_at: "a", score: 1, total_questions: 3 }), // 33.33
    ]);
    expect(summary.averagePercent).toBe(33);
    expect(summary.bestPercent).toBe(33);
  });
});

describe("distinctSubjects", () => {
  it("keeps first-seen order and drops null and empty subjects", () => {
    expect(
      distinctSubjects([
        attempt({ subject: "Math" }),
        attempt({ subject: null }),
        attempt({ subject: "Math" }),
        attempt({ subject: "" }),
        attempt({ subject: "Science" }),
      ]),
    ).toEqual(["Math", "Science"]);
  });
});

describe("splitSubjectsByTerm", () => {
  it("splits attempted subjects into the term catalog and the rest", () => {
    expect(
      splitSubjectsByTerm(["Math", "Science", "Biology"], ["Math", "History"]),
    ).toEqual({ inTerm: ["Math"], outsideTerm: ["Science", "Biology"] });
  });

  it("keeps every attempted subject outside an empty catalog", () => {
    expect(splitSubjectsByTerm(["Math"], [])).toEqual({
      inTerm: [],
      outsideTerm: ["Math"],
    });
  });

  it("puts every attempted subject in the term when the catalog covers them all", () => {
    expect(
      splitSubjectsByTerm(["Math", "History"], ["Math", "History", "Art"]),
    ).toEqual({
      inTerm: ["Math", "History"],
      outsideTerm: [],
    });
  });

  it("returns empty sides when nothing was attempted", () => {
    expect(splitSubjectsByTerm([], ["Math"])).toEqual({
      inTerm: [],
      outsideTerm: [],
    });
  });
});

describe("completionRatio", () => {
  it("returns null for a zero denominator", () => {
    expect(completionRatio(0, 0)).toBeNull();
    expect(completionRatio(3, 0)).toBeNull();
  });

  it("rounds the ratio", () => {
    expect(completionRatio(1, 4)).toBe(25);
    expect(completionRatio(2, 3)).toBe(67);
  });

  it("can exceed 100 (units note: items vs lectures, spec 074 §7)", () => {
    expect(completionRatio(5, 4)).toBe(125);
  });
});

describe("weeklyTrend", () => {
  // Fixed reference instant: 2026-12-16T12:00:00Z.
  const NOW = new Date("2026-12-16T12:00:00Z");
  const daysAgo = (days: number, hours = 0) =>
    new Date(NOW.getTime() - days * 86_400_000 - hours * 3_600_000).toISOString();

  it("returns four oldest-first buckets with zero attempts by default", () => {
    expect(weeklyTrend([], { now: NOW })).toEqual([
      { weeksAgo: 3, attempts: 0, averagePercent: null },
      { weeksAgo: 2, attempts: 0, averagePercent: null },
      { weeksAgo: 1, attempts: 0, averagePercent: null },
      { weeksAgo: 0, attempts: 0, averagePercent: null },
    ]);
  });

  it("buckets by rolling 7-day windows ending at now", () => {
    const trend = weeklyTrend(
      [
        attempt({
          created_at: daysAgo(0),
          finished_at: daysAgo(0),
          score: 8,
        }), // exactly now -> current bucket
        attempt({ created_at: daysAgo(6, 23) }), // 7d - 1h -> current bucket
        attempt({ created_at: daysAgo(7) }), // exactly 7d -> weeksAgo 1
        attempt({ created_at: daysAgo(14) }), // exactly 14d -> weeksAgo 2
        attempt({ created_at: daysAgo(21) }), // exactly 21d -> weeksAgo 3
        attempt({ created_at: daysAgo(27, 23) }), // 28d - 1h -> weeksAgo 3
      ],
      { now: NOW },
    );
    expect(trend.map((bucket) => bucket.attempts)).toEqual([2, 1, 1, 2]);
  });

  it("excludes attempts older than the window from the trend", () => {
    const trend = weeklyTrend([attempt({ created_at: daysAgo(28) })], {
      now: NOW,
    });
    expect(trend.every((bucket) => bucket.attempts === 0)).toBe(true);
  });

  it("clamps future-stamped attempts into the current bucket", () => {
    const trend = weeklyTrend(
      [
        attempt({
          created_at: new Date(NOW.getTime() + 3_600_000).toISOString(),
        }),
      ],
      { now: NOW },
    );
    expect(trend[trend.length - 1].attempts).toBe(1);
  });

  it("averages only FINISHED attempts per bucket", () => {
    const trend = weeklyTrend(
      [
        attempt({
          created_at: daysAgo(0),
          finished_at: daysAgo(0),
          score: 8,
        }), // 80
        attempt({
          created_at: daysAgo(1),
          finished_at: daysAgo(1),
          score: 6,
        }), // 60
        attempt({ created_at: daysAgo(1) }), // unfinished start, attempt count only
      ],
      { now: NOW },
    );
    const current = trend[trend.length - 1];
    expect(current.attempts).toBe(3);
    expect(current.averagePercent).toBe(70);
  });

  it("reports null average for buckets with unfinished attempts only", () => {
    const trend = weeklyTrend([attempt({ created_at: daysAgo(0) })], {
      now: NOW,
    });
    expect(trend[trend.length - 1]).toEqual({
      weeksAgo: 0,
      attempts: 1,
      averagePercent: null,
    });
  });

  it("honors a custom window size", () => {
    const trend = weeklyTrend(
      [attempt({ created_at: daysAgo(1) }), attempt({ created_at: daysAgo(21) })],
      { weeks: 2, now: NOW },
    );
    expect(trend).toHaveLength(2);
    expect(trend.map((bucket) => bucket.attempts)).toEqual([0, 1]); // 21d excluded
  });

  it("ignores invalid timestamps", () => {
    const trend = weeklyTrend([attempt({ created_at: "not-a-date" })], {
      now: NOW,
    });
    expect(trend.every((bucket) => bucket.attempts === 0)).toBe(true);
  });
});
