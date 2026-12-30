import { describe, expect, it, vi, afterEach } from "vitest";

import { resolveTenantDisplayName } from "../tenant-display-name";

// Issue #527 — the first-run headline names the active institution from the
// tenant config's display name; unset returns null so the component uses the
// localized fallback from the `onboarding` namespace.
describe("resolveTenantDisplayName", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns null when no faculty preset is configured", () => {
    vi.stubEnv("NEXT_PUBLIC_FACULTY", "");
    expect(resolveTenantDisplayName("ar")).toBeNull();
    expect(resolveTenantDisplayName("en")).toBeNull();
  });

  it("returns null for an unknown preset id (typo degrades, never throws)", () => {
    vi.stubEnv("NEXT_PUBLIC_FACULTY", "typo-faculty");
    expect(resolveTenantDisplayName("en")).toBeNull();
  });

  it("returns the tenant config display name per locale", () => {
    vi.stubEnv("NEXT_PUBLIC_FACULTY", "masnu-x");
    expect(resolveTenantDisplayName("en")).toBe("MASNU-X");
    expect(resolveTenantDisplayName("ar")).toBe("ماسنو اكس");
  });

  it("resolves the ar table for an ar-prefixed locale and en otherwise", () => {
    vi.stubEnv("NEXT_PUBLIC_FACULTY", "bis");
    expect(resolveTenantDisplayName("ar-EG")).toBe("BIS X");
    expect(resolveTenantDisplayName("EN")).toBe("BIS X");
    // No locale passed: the app default is ar.
    expect(resolveTenantDisplayName()).toBe("BIS X");
  });
});
