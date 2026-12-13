// Spec 071 (#465) — ZANE prefers official material and labels provenance.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { chain } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return { chain: createSupabaseMock({ data: [], error: null }) };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));

import { queryCache } from "@/lib/queryCache";
import { fetchStudentSummaries } from "../platformRetriever";
import type { StudentAgentSource } from "../platformRetriever";
import { buildStudentContext } from "../contextBuilder";

const academic = { level: 1, semester: 1 };

const summaryRow = (id: string, source: string) => ({
  id,
  title: `t-${id}`,
  subject: "math",
  year: "2026",
  department: "cs",
  content: "body",
  created_at: "2026-01-01T00:00:00Z",
  avg_rating: 0,
  reviews_count: 0,
  status: "approved",
  pdf_url: null,
  source,
});

beforeEach(() => {
  chain.calls.length = 0;
  chain.resetResponses();
  queryCache.invalidatePrefix("student_agent:");
});

describe("fetchStudentSummaries (spec 071)", () => {
  it("asks for the source column and orders official material first", async () => {
    chain.respondWith({ data: [summaryRow("1", "official")], error: null }, { table: "summaries_with_ratings" });
    await fetchStudentSummaries(academic);

    const orders = chain.calls
      .filter((c) => c.table === "summaries_with_ratings" && c.method === "order")
      .map((c) => c.args);
    expect(orders).toEqual([
      ["source", { ascending: false }],
      ["avg_rating", { ascending: false }],
      ["created_at", { ascending: false }],
    ]);
    const select = chain.calls.find(
      (c) => c.table === "summaries_with_ratings" && c.method === "select",
    )!;
    expect(String(select.args[0])).toContain("source");
  });

  it("carries provenance in meta; an unknown source is community", async () => {
    chain.respondWith(
      {
        data: [summaryRow("1", "official"), summaryRow("2", "community"), summaryRow("3", "weird")],
        error: null,
      },
      { table: "summaries_with_ratings" },
    );
    const items = await fetchStudentSummaries(academic);
    expect(items.map((i) => i.meta?.source)).toEqual(["official", "community", "community"]);
  });

  it("does not serve an entry cached under the pre-provenance key", async () => {
    const stale: StudentAgentSource[] = [
      { source_id: "summary:stale", title: "stale", snippet: "x", meta: {} },
    ];
    queryCache.set("student_agent:summaries:lvl:1:sem:1:q:", stale, 60_000);
    chain.respondWith({ data: [summaryRow("1", "official")], error: null }, { table: "summaries_with_ratings" });

    const items = await fetchStudentSummaries(academic);
    expect(items.map((i) => i.source_id)).toEqual(["summary:1"]);
  });
});

describe("buildStudentContext provenance labels (spec 071)", () => {
  it("labels official and student-sourced summaries differently, official first", async () => {
    chain.respondWith(
      { data: [summaryRow("1", "official"), summaryRow("2", "community")], error: null },
      { table: "summaries_with_ratings" },
    );
    const { context } = await buildStudentContext(academic, "");
    expect(context).toContain("مادة رسمية معتمدة");
    expect(context).toContain("ملخص طلابي غير رسمي");
    expect(context.indexOf("مادة رسمية معتمدة")).toBeLessThan(
      context.indexOf("ملخص طلابي غير رسمي"),
    );
  });
});
