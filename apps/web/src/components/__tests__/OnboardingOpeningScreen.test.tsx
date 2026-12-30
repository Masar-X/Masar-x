// Issue #527 — first-run institutional opening screen.
//
// Two contracts are pinned here:
//  1. behaviour: a first-run student sees the screen once, a returning
//     student never sees it, and the institution name is interpolated into
//     the headline (never concatenated);
//  2. no copy is hardcoded: the component source contains no literal
//     user-facing string — every visible character comes from next-intl.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

const states = vi.hoisted(() => ({
  user: null as { id: string } | null,
  authLoading: false,
  isAdmin: false,
  academicLoading: false,
  fetchFailed: false,
  level: null as number | null,
  semester: null as number | null,
  departmentId: null as number | null,
  tenantName: "MASNU-X" as string | null,
}));

vi.mock("next-intl", () => nextIntlMockFactory());

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: states.user,
    loading: states.authLoading,
    isAdmin: states.isAdmin,
  }),
}));

vi.mock("@/hooks/useUserAcademic", () => ({
  useUserAcademic: () => ({
    academic: {
      level: states.level,
      semester: states.semester,
      department_id: states.departmentId,
    },
    loading: states.academicLoading,
    fetchFailed: states.fetchFailed,
  }),
}));

vi.mock("@/lib/tenant-display-name", () => ({
  resolveTenantDisplayName: () => states.tenantName,
}));

import {
  OnboardingOpeningScreen,
  OPENING_SEEN_STORAGE_KEY,
} from "../OnboardingOpeningScreen";

function setFirstRunStudent() {
  states.user = { id: "student-1" };
  states.authLoading = false;
  states.isAdmin = false;
  states.academicLoading = false;
  states.fetchFailed = false;
  states.level = null;
  states.semester = null;
  states.departmentId = null;
}

function setReturningStudent() {
  states.user = { id: "student-1" };
  states.level = 2;
  states.semester = 1;
}

beforeEach(() => {
  vi.clearAllMocks();
  setMockIntlLocale("en");
  states.tenantName = "MASNU-X";
  localStorage.clear();
  setFirstRunStudent();
});

describe("OnboardingOpeningScreen — first run", () => {
  it("shows the institutional headline, one body paragraph and one CTA", () => {
    render(<OnboardingOpeningScreen />);

    // The mock translator echoes "onboarding.opening.<key> <values>" — the
    // interpolation is what carries the tenant name.
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /onboarding\.opening\.headline/,
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      '"name":"MASNU-X"',
    );
    expect(screen.getByText("onboarding.opening.body")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "onboarding.opening.cta" }),
    ).toBeInTheDocument();
    // Exactly three elements: one headline, one paragraph, one CTA.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
    expect(screen.getAllByRole("paragraph")).toHaveLength(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });

  it("uses the onboarding fallback name message when the tenant name is unset", () => {
    states.tenantName = null;
    render(<OnboardingOpeningScreen />);
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: /"name":"onboarding\.opening\.fallbackName"/,
      }),
    ).toBeInTheDocument();
  });

  it("hides after the CTA is used and remembers the dismissal", () => {
    const { container } = render(<OnboardingOpeningScreen />);
    fireEvent.click(
      screen.getByRole("button", { name: "onboarding.opening.cta" }),
    );

    expect(container).toBeEmptyDOMElement();
    expect(localStorage.getItem(OPENING_SEEN_STORAGE_KEY)).toBe("1");
  });

  it("does not render again once the dismissal is stored", () => {
    localStorage.setItem(OPENING_SEEN_STORAGE_KEY, "1");
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("OnboardingOpeningScreen — who never sees it", () => {
  it("never shows for a returning student (academic details already set)", () => {
    setReturningStudent();
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();
  });

  it("never shows for a returning student even without a stored dismissal", () => {
    setReturningStudent();
    render(<OnboardingOpeningScreen />);
    expect(localStorage.getItem(OPENING_SEEN_STORAGE_KEY)).toBeNull();
    expect(
      screen.queryByRole("button", { name: "onboarding.opening.cta" }),
    ).toBeNull();
  });

  it("never shows while the profile fetch failed (academics unknown, not empty)", () => {
    states.fetchFailed = true;
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();
  });

  it("never shows to an admin", () => {
    states.isAdmin = true;
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();
  });

  it("never shows to a signed-out visitor", () => {
    states.user = null;
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing until auth and academic state settle", () => {
    states.academicLoading = true;
    const { container, rerender } = render(<OnboardingOpeningScreen />);
    expect(container).toBeEmptyDOMElement();

    states.academicLoading = false;
    rerender(<OnboardingOpeningScreen />);
    expect(
      screen.getByRole("button", { name: "onboarding.opening.cta" }),
    ).toBeInTheDocument();
  });
});

describe("OnboardingOpeningScreen — RTL", () => {
  it("sets dir=rtl for arabic and dir=ltr for english", () => {
    setMockIntlLocale("ar");
    const ar = render(<OnboardingOpeningScreen />);
    expect(ar.container.firstElementChild).toHaveAttribute("dir", "rtl");
    ar.unmount();

    setMockIntlLocale("en");
    const en = render(<OnboardingOpeningScreen />);
    expect(en.container.firstElementChild).toHaveAttribute("dir", "ltr");
  });

  it("renders no directional icon (nothing that can mirror wrong)", () => {
    const { container } = render(<OnboardingOpeningScreen />);
    expect(container.querySelectorAll("svg, img")).toHaveLength(0);
  });

  it("renders headline, body and CTA in vertical order inside a full-viewport overlay", () => {
    const { container } = render(<OnboardingOpeningScreen />);
    const overlay = container.firstElementChild!;
    expect(overlay.className).toMatch(/fixed\s+inset-0/);
    const section = overlay.firstElementChild!;
    expect([...section.children].map((node) => node.tagName)).toEqual([
      "H1",
      "P",
      "BUTTON",
    ]);
  });
});

// The issue's explicit requirement: the suite must fail if a literal
// user-facing string appears in the component.
describe("OnboardingOpeningScreen — no hardcoded user-facing strings", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const componentPath = path.resolve(here, "../OnboardingOpeningScreen.tsx");
  // Line/block comments are stripped first: they are documentation, not copy.
  const source = fs
    .readFileSync(componentPath, "utf8")
    .replace(/\/\/[^\n]*/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "");

  /** Tailwind-ish class tokens a component may legitimately quote. */
  const CLASS_TOKEN = /^[a-z0-9:[\]/_.%!-]+$/;
  const CLASS_PREFIXES = [
    "text-",
    "font-",
    "mt-",
    "mb-",
    "mx-",
    "my-",
    "px-",
    "py-",
    "w-",
    "max-",
    "min-",
    "bg-",
    "border-",
    "rounded-",
    "shadow-",
    "inline-",
    "flex",
    "grid",
    "items-",
    "justify-",
    "overflow-",
    "transition-",
    "hover:",
    "sm:",
    "md:",
    "lg:",
    "dark:",
    "modern-card",
    "absolute",
    "relative",
    "block",
    "hidden",
    "fixed",
  ];

  /** A quoted value a component may legitimately contain. */
  function isStructural(literal: string): boolean {
    const value = literal.trim();
    if (!value) return true;
    // Module specifiers ("@/contexts/AuthContext", "./x").
    if (
      value.startsWith("@/") ||
      value.startsWith("./") ||
      value.startsWith("../")
    ) {
      return true;
    }
    // "use client" / "use server" directives, numeric storage sentinels.
    if (value === "use client" || value === "use server") return true;
    if (/^\d+$/.test(value)) return true;
    // Identifier-shaped tokens: storage key, "rtl"/"ltr", message keys,
    // attribute values. No spaces, no capitals beyond a leading brand word.
    if (!/\s/.test(value) && /^[A-Za-z][A-Za-z0-9_.:-]*$/.test(value)) {
      return true;
    }
    // Class lists: every whitespace-separated token is class-shaped and at
    // least one carries a known utility prefix or a variant separator.
    const tokens = value.split(/\s+/);
    const allClassShaped = tokens.every((token) => CLASS_TOKEN.test(token));
    const hasUtilityPrefix = tokens.some((token) =>
      CLASS_PREFIXES.some((prefix) => token.startsWith(prefix)),
    );
    return allClassShaped && hasUtilityPrefix;
  }

  it("quotes no user-facing literal (single, double or template quotes)", () => {
    const quoted = [
      ...source.matchAll(/(["'`])([^"'`\\\n]+)\1/g),
    ].map((m) => m[2]);
    const offending = quoted.filter((value) => !isStructural(value));

    expect(
      offending,
      `user-facing literal(s) in the component: ${offending.join(" | ")}`,
    ).toEqual([]);
  });

  it("has no literal text between JSX tags", () => {
    const jsxText = [...source.matchAll(/>\s*([A-Za-z][^<>{}]*?)\s*</g)]
      .map((m) => m[1].trim())
      .filter(Boolean);

    expect(
      jsxText,
      `literal JSX node(s) in the component: ${jsxText.join(" | ")}`,
    ).toEqual([]);
  });

  it("has no Arabic characters (Arabic copy belongs in the message files)", () => {
    // Escaped so the assertion itself never carries a literal either.
    expect(/[\u0600-\u06FF]/.test(source)).toBe(false);
  });
});
