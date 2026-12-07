import { describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

// src/proxy.ts edge proxy — next-intl ESM doesn't resolve under the vitest
// node loader (same reason proxy.test.ts mocks it); addSecurityHeaders never
// touches it. Keep this suite isolated.
vi.mock("next-intl/middleware", () => ({ default: vi.fn(() => () => null) }));
vi.mock("next-intl/routing", () => ({ defineRouting: vi.fn((r: unknown) => r) }));

import { addSecurityHeaders } from "../proxy";
import { CONTEXT7_ASK_ENDPOINT, context7LinkHeaderValue } from "masarx-shared/context7";

// Context7 Ask (spec 069), step 5: `Link … rel="search"`, appended next to any
// existing `Link`, on every page response.
describe("Context7 Link header (spec 069)", () => {
  const CONTEXT7_LINK = `<${CONTEXT7_ASK_ENDPOINT}>; rel="search"; type="text/plain"; title="Search masarx.vercel.app"`;

  it("context7LinkHeaderValue() builds the exact required header", () => {
    expect(context7LinkHeaderValue()).toBe(CONTEXT7_LINK);
  });

  it("appends Context7 Link WITHOUT removing an existing Link header", () => {
    const response = NextResponse.next();
    // next-intl emits rel=alternate hreflang; React/Next emit rel=preload…
    response.headers.append("Link", '<https://masarx.vercel.app/ar>; rel="alternate"; hreflang="ar"');
    response.headers.append("Link", '</_next/static/chunks/x.css>; rel=preload; as="style"');

    addSecurityHeaders(response, "test-nonce", null);

    const link = response.headers.get("Link") ?? "";
    // existing preserved…
    expect(link).toContain('rel="alternate"; hreflang="ar"');
    expect(link).toContain('rel=preload; as="style"');
    // …and Context7 added alongside
    expect(link).toContain('rel="search"');
    expect(link).toContain(CONTEXT7_ASK_ENDPOINT);
    expect(link).toContain('type="text/plain"');
    expect(link).toContain('title="Search masarx.vercel.app"');
    expect(link).toContain(CONTEXT7_LINK);
  });

  it("adds Context7 Link even when no Link header exists yet", () => {
    const response = NextResponse.next();
    addSecurityHeaders(response, "n", null);
    expect(response.headers.get("Link")).toBe(CONTEXT7_LINK);
  });

  it("still sets the other security headers", () => {
    const response = NextResponse.next();
    addSecurityHeaders(response, "n", null);
    expect(response.headers.get("X-Frame-Options")).toBe("DENY");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src");
  });
});
