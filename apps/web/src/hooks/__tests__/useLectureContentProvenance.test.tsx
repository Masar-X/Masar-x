// Spec 071 (#465) — the lecture panel must survive a database that has not
// received the provenance migration yet. Kept beside the spec 040 hook tests
// (useLectureContent.test.tsx) so those keep the shared chain mock.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

const selects: Record<string, string[]> = {};
let summariesAttempts = 0;

vi.mock("@/lib/supabase", () => {
  const builder = (table: string) => {
    const chain = {
      select: (columns: string) => {
        (selects[table] ||= []).push(columns);
        return chain;
      },
      eq: () => chain,
      or: () => chain,
      order: () => chain,
      limit: () => chain,
      then: (
        onFulfilled: (value: unknown) => unknown,
        onRejected: (reason: unknown) => unknown,
      ) => {
        let result: unknown = { data: [], error: null };
        if (table === "summaries") {
          summariesAttempts += 1;
          result =
            summariesAttempts === 1
              ? {
                  data: null,
                  error: {
                    code: "42703",
                    message: "column summaries.source does not exist",
                  },
                }
              : {
                  data: [
                    {
                      id: "s1",
                      title: "legacy summary",
                      subject: "math",
                      status: "approved",
                      created_at: "2026-01-01T00:00:00Z",
                      lecture_key: "lec-1",
                    },
                  ],
                  error: null,
                };
        }
        return Promise.resolve(result).then(onFulfilled, onRejected);
      },
    };
    return chain;
  };
  return { supabase: { from: (table: string) => builder(table) } };
});

import { isMissingColumnError, useLectureContent } from "../useLectureContent";

// Stable identities: the hook's effect keys on the lecture object, so a fresh
// literal per render would re-run the query.
const lecture = { id: "l1", lecture_key: "lec-1" };
const lecturesIndex: { id: string; title: string; lecture_key: string }[] = [];

beforeEach(() => {
  for (const key of Object.keys(selects)) delete selects[key];
  summariesAttempts = 0;
});

describe("isMissingColumnError", () => {
  it("recognises the PostgREST missing-column error and nothing else", () => {
    expect(isMissingColumnError({ code: "42703" })).toBe(true);
    expect(
      isMissingColumnError({ message: "column summaries.source does not exist" }),
    ).toBe(true);
    expect(isMissingColumnError({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isMissingColumnError(null)).toBe(false);
    expect(isMissingColumnError(new Error("network"))).toBe(false);
  });
});

describe("useLectureContent provenance rollout guard", () => {
  it("retries with the legacy columns when the provenance ones are missing", async () => {
    const { result } = renderHook(() =>
      useLectureContent({ show: true, subject: "math", lecture, lecturesIndex }),
    );

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(selects.summaries?.[0]).toContain("source");
    expect(selects.summaries?.[1]).not.toContain("source");
    expect(result.current.summaries.map((row) => row.id)).toEqual(["s1"]);
    // The other three tables are still fetched, so one failing query cannot
    // blank the lecture panel.
    expect(selects.videos?.[0]).toBeTruthy();
    expect(selects.quizzes?.[0]).toBeTruthy();
  });
});
