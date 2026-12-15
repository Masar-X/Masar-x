// Spec 071 (#465) — provenance helpers behind the Official/Community split.
import { describe, expect, it } from "vitest";
import {
  materialSourceOf,
  provenanceBadge,
  splitSummariesBySource,
} from "../material";

describe("materialSourceOf", () => {
  it("treats a missing, null or unknown source as community", () => {
    expect(materialSourceOf({ source: "official" })).toBe("official");
    expect(materialSourceOf({ source: "community" })).toBe("community");
    expect(materialSourceOf({ source: undefined })).toBe("community");
    expect(materialSourceOf({ source: null })).toBe("community");
    expect(materialSourceOf({ source: "bogus" })).toBe("community");
  });
});

describe("splitSummariesBySource", () => {
  it("splits by the explicit column and never promotes an unknown row", () => {
    const rows = [
      { id: "a", source: "official" as const },
      { id: "b", source: "community" as const },
      { id: "c", source: undefined },
      { id: "d", source: null },
      { id: "e", source: "bogus" as unknown as "official" },
    ];
    const { official, community } = splitSummariesBySource(rows);
    expect(official.map((r) => r.id)).toEqual(["a"]);
    expect(community.map((r) => r.id)).toEqual(["b", "c", "d", "e"]);
  });
});

describe("provenanceBadge", () => {
  const base = {
    id: "s1",
    title: "t",
    created_at: "2026-09-01T00:00:00Z",
    status: "approved",
  };

  it("names the doctor only when the author verified their own upload", () => {
    expect(
      provenanceBadge({ ...base, source: "official", user_id: "doctor-1", verified_by: "doctor-1" }),
    ).toBe("doctor");
  });

  it("falls back to the faculty wording for an independent review", () => {
    expect(
      provenanceBadge({ ...base, source: "official", user_id: "admin-1", verified_by: "doctor-1" }),
    ).toBe("faculty");
  });

  it("never badges community, pending, rejected or unverified rows", () => {
    expect(
      provenanceBadge({ ...base, source: "community", user_id: "a", verified_by: "a" }),
    ).toBeNull();
    expect(
      provenanceBadge({ ...base, status: "pending", source: "official", user_id: "a", verified_by: "a" }),
    ).toBeNull();
    expect(
      provenanceBadge({ ...base, status: "rejected", source: "official", user_id: "a", verified_by: "a" }),
    ).toBeNull();
    expect(
      provenanceBadge({ ...base, source: "official", user_id: "a", verified_by: null }),
    ).toBeNull();
    expect(provenanceBadge({ ...base, source: undefined })).toBeNull();
  });
});
