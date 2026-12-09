// #456: the pilot's signup source is a short slug carried by ?src= and kept in
// a first-party cookie until the student signs up. Everything that decides
// whether a value is stored is tested here, because a wrong value means an
// unattributable registration on the day the pilot is read.
//
// This file runs on node (.test.ts), so the DOM-touching helpers are driven
// through the `doc` argument they accept instead of a real document. The
// jsdom half of the behaviour (a real cookie, a real component) is covered by
// components/__tests__/PilotSourceCapture.test.tsx.
import { describe, expect, it } from "vitest";

import {
  PILOT_SOURCE_COOKIE,
  PILOT_SOURCE_MAX_LENGTH,
  buildPilotSourceCookie,
  currentPilotSource,
  pilotSignupData,
  pilotSourceFromCookie,
  pilotSourceFromSearch,
  rememberPilotSource,
  sanitizePilotSource,
} from "../pilot";

/** Minimal stand-in for a Document: the helpers only read/write `.cookie`. */
function fakeDoc(search = "", cookie = "") {
  return {
    cookie,
    location: { search, protocol: "https:" },
  } as unknown as Document;
}

describe("sanitizePilotSource", () => {
  it("keeps a plain slug and lowercases it", () => {
    expect(sanitizePilotSource("group-2")).toBe("group-2");
    expect(sanitizePilotSource("  Group-2  ")).toBe("group-2");
    expect(sanitizePilotSource("survey.week1")).toBe("survey.week1");
  });

  it("drops anything that is not a slug", () => {
    expect(sanitizePilotSource("")).toBeNull();
    expect(sanitizePilotSource("   ")).toBeNull();
    expect(sanitizePilotSource(null)).toBeNull();
    expect(sanitizePilotSource(undefined)).toBeNull();
    expect(sanitizePilotSource("group 2")).toBeNull();
    expect(sanitizePilotSource("https://example.com/x")).toBeNull();
    expect(sanitizePilotSource("-leading-dash")).toBeNull();
    expect(sanitizePilotSource("مجموعة")).toBeNull();
  });

  it("caps the length instead of storing an unbounded string", () => {
    const long = "a".repeat(PILOT_SOURCE_MAX_LENGTH + 20);
    expect(sanitizePilotSource(long)).toHaveLength(PILOT_SOURCE_MAX_LENGTH);
  });
});

describe("pilotSourceFromSearch", () => {
  it("reads src and ignores other params", () => {
    expect(pilotSourceFromSearch("?src=group-2&utm=whatsapp")).toBe("group-2");
    expect(pilotSourceFromSearch("?utm=whatsapp")).toBeNull();
    expect(pilotSourceFromSearch("")).toBeNull();
  });

  it("rejects a value that is not a slug", () => {
    expect(pilotSourceFromSearch("?src=group%202")).toBeNull();
  });
});

describe("cookie handling", () => {
  it("builds a scoped, one-week cookie and reads it back", () => {
    const header = buildPilotSourceCookie("group-2", true);
    expect(header).toContain("Path=/");
    expect(header).toContain("SameSite=Lax");
    expect(header).toContain("Max-Age=604800");
    expect(header).toContain("Secure");
    expect(buildPilotSourceCookie("group-2", false)).not.toContain("Secure");

    expect(pilotSourceFromCookie(`${PILOT_SOURCE_COOKIE}=group-2`)).toBe("group-2");
    expect(pilotSourceFromCookie(`other=1; ${PILOT_SOURCE_COOKIE}=group-2; x=y`)).toBe("group-2");
    expect(pilotSourceFromCookie("other=1")).toBeNull();
    expect(pilotSourceFromCookie("")).toBeNull();
  });

  it("remembers ?src= and falls back to it on a later visit", () => {
    const doc = fakeDoc("");
    expect(rememberPilotSource("?src=group-2", doc)).toBe("group-2");
    // Second visit, no query string: the cookie written above carries it.
    expect(rememberPilotSource("", doc)).toBe("group-2");
    expect(currentPilotSource(doc)).toBe("group-2");
  });

  it("prefers the URL over the stored cookie", () => {
    const doc = fakeDoc("?src=group-7", `${PILOT_SOURCE_COOKIE}=group-2`);
    expect(currentPilotSource(doc)).toBe("group-7");
  });

  it("returns null when nothing was ever captured", () => {
    const doc = fakeDoc("");
    expect(rememberPilotSource("", doc)).toBeNull();
    expect(currentPilotSource(doc)).toBeNull();
  });
});

describe("pilotSignupData", () => {
  it("wraps a source as Supabase signup metadata", () => {
    expect(pilotSignupData("group-2")).toEqual({ data: { pilot_source: "group-2" } });
  });

  it("is undefined without a usable source, so signUp stays a plain call", () => {
    expect(pilotSignupData(null)).toBeUndefined();
    expect(pilotSignupData("not a slug")).toBeUndefined();
  });
});
