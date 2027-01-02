import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";

// Module-level mocks keep the hook import side-effect-free: ../lib/supabase
// builds a real client at import time. The context read is pinned to
// undefined so the hook exercises its own local fetch path.
const { chain } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return { chain: createSupabaseMock({ data: null, error: null }) };
});

vi.mock("../../lib/supabase", () => ({ supabase: chain.supabase }));
vi.mock("@/contexts/PlatformSettingsContext", () => ({
  useOptionalPlatformSettingsContext: () => undefined,
}));

// Issue #276 — the JSONB value reader behind the hook's default_semester
// fetch. platform_settings.value is generated-typed `Json`; the documented
// shape for the key is `{ semester: number }` (PlatformSettingsContext).
import { DEFAULT_FALLBACK_SEMESTER } from "@/lib/platformSettings";
import { queryCache } from "@/lib/queryCache";
import { readDefaultSemesterValue, usePlatformSettings } from "../usePlatformSettings";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  queryCache.invalidatePrefix("");
  chain.calls.length = 0;
  chain.resetResponses();
});

describe("readDefaultSemesterValue", () => {
  it("reads a numeric semester", () => {
    expect(readDefaultSemesterValue({ semester: 2 })).toBe(2);
    expect(readDefaultSemesterValue({ semester: 3 })).toBe(3);
  });

  it("coerces numeric strings; null/undefined semester falls back to the fallback constant", () => {
    expect(readDefaultSemesterValue({ semester: "2" })).toBe(2);
    expect(readDefaultSemesterValue({ semester: null })).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ semester: undefined })).toBe(DEFAULT_FALLBACK_SEMESTER);
  });

  it("clamps non-finite and non-positive values to the fallback constant (cache never persists NaN/0)", () => {
    expect(readDefaultSemesterValue({ semester: "not-a-number" })).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ semester: 0 })).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ semester: -2 })).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ semester: Number.NaN })).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ semester: Number.POSITIVE_INFINITY })).toBe(
      DEFAULT_FALLBACK_SEMESTER,
    );
  });

  it("returns the fallback constant for non-object or shapeless JSON values", () => {
    expect(readDefaultSemesterValue(null)).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue(undefined)).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue("2")).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue(2)).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue([1, 2])).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(readDefaultSemesterValue({ other: 2 })).toBe(DEFAULT_FALLBACK_SEMESTER);
  });
});

describe("usePlatformSettings local fetch path (no context)", () => {
  it("treats an absent row (empty maybeSingle result) as the fallback constant with no thrown error", async () => {
    chain.respondWith(
      { data: null, error: null },
      { table: "platform_settings", method: "maybeSingle" },
    );

    const { result } = renderHook(() => usePlatformSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(chain.calls.find((c) => c.method === "eq")!.args).toEqual([
      "key",
      "default_semester",
    ]);
    expect(chain.calls.some((c) => c.method === "maybeSingle")).toBe(true);
    expect(chain.calls.some((c) => c.method === "single")).toBe(false);

    expect(result.current.isFallback).toBe(true);
    expect(result.current.defaultSemester).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(localStorage.getItem("defaultSemester")).toBe(String(DEFAULT_FALLBACK_SEMESTER));
    expect(queryCache.get<{ default_semester: number }>("platform_settings")).toEqual({
      default_semester: DEFAULT_FALLBACK_SEMESTER,
    });
  });

  it("reads a present default_semester row unchanged", async () => {
    chain.respondWith(
      { data: { key: "default_semester", value: { semester: 2 } }, error: null },
      { table: "platform_settings", method: "maybeSingle" },
    );

    const { result } = renderHook(() => usePlatformSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.defaultSemester).toBe(2);
    expect(localStorage.getItem("defaultSemester")).toBe("2");
    expect(queryCache.get<{ default_semester: number }>("platform_settings")).toEqual({
      default_semester: 2,
    });
  });

  it("tolerates PGRST205 (table missing) and falls back to the fallback constant", async () => {
    chain.respondWith(
      { data: null, error: { message: "schema cache", code: "PGRST205" } },
      { table: "platform_settings", method: "maybeSingle" },
    );

    const { result } = renderHook(() => usePlatformSettings());
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.defaultSemester).toBe(DEFAULT_FALLBACK_SEMESTER);
    expect(localStorage.getItem("defaultSemester")).toBe(String(DEFAULT_FALLBACK_SEMESTER));
  });
});
