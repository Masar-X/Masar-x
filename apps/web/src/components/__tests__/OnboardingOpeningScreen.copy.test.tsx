// Issue #527 — real next-intl message contracts for the first-run screen.
//
// Unlike the sibling behaviour suite (namespace-echo mock), this renders with
// the REAL `onboarding.json` messages and ONLY the `onboarding` namespace in
// the provider — so a lookup into any other namespace, a hardcoded literal,
// or a wrong CTA string fails the test.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import arOnboarding from "masarx-shared/messages/ar/onboarding.json";
import enOnboarding from "masarx-shared/messages/en/onboarding.json";

const states = vi.hoisted(() => ({
  tenantName: "MASNU-X" as string | null,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "student-1" },
    loading: false,
    isAdmin: false,
  }),
}));

vi.mock("@/hooks/useUserAcademic", () => ({
  useUserAcademic: () => ({
    academic: { level: null, semester: null, department_id: null },
    loading: false,
    fetchFailed: false,
  }),
}));

vi.mock("@/lib/tenant-display-name", () => ({
  resolveTenantDisplayName: () => states.tenantName,
}));

import {
  OnboardingOpeningScreen,
  OPENING_SEEN_STORAGE_KEY,
} from "../OnboardingOpeningScreen";

function renderInLocale(locale: "ar" | "en") {
  const messages = locale === "ar" ? arOnboarding : enOnboarding;
  return render(
    <NextIntlClientProvider locale={locale} messages={{ onboarding: messages }}>
      <OnboardingOpeningScreen />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  localStorage.clear();
  states.tenantName = "MASNU-X";
});

describe("onboarding.opening — exact copy from next-intl", () => {
  it("English: headline interpolates the tenant name, one body paragraph, exact CTA", () => {
    renderInLocale("en");

    expect(
      screen.getByRole("heading", { level: 1, name: "Welcome to MASNU-X" }),
    ).toBeInTheDocument();
    const body = screen.getByText(/This is your study home for the semester/);
    expect(body.tagName).toBe("P");
    expect(body).toHaveTextContent(/your courses/);
    expect(body).toHaveTextContent(/your schedule/);
    expect(body).toHaveTextContent(/interactive quizzes/);
    expect(body).toHaveTextContent(/ZANE, the curriculum-aware tutor/);
    expect(body).toHaveTextContent(/answers from your own course material/);
    expect(
      screen.getByRole("button", { name: "Set Up My Workspace" }),
    ).toBeInTheDocument();
  });

  it("Arabic: headline interpolates the tenant name in Arabic word order, exact CTA", () => {
    renderInLocale("ar");

    expect(
      screen.getByRole("heading", { level: 1, name: "أهلاً بك في MASNU-X" }),
    ).toBeInTheDocument();
    const body = screen.getByText(/هنا مقر دراستك في هذا الترم/);
    expect(body.tagName).toBe("P");
    expect(body).toHaveTextContent(/مساقاتك/);
    expect(body).toHaveTextContent(/جدولك الدراسي/);
    expect(body).toHaveTextContent(/اختبارات تفاعلية/);
    expect(body).toHaveTextContent(/زين/);
    expect(
      screen.getByRole("button", { name: "ابدأ إعداد مسارك" }),
    ).toBeInTheDocument();
  });

  it("falls back to Masar-X in both locales when the tenant name is unset", () => {
    states.tenantName = null;
    const en = renderInLocale("en");
    expect(
      screen.getByRole("heading", { level: 1, name: "Welcome to Masar-X" }),
    ).toBeInTheDocument();
    en.unmount();

    renderInLocale("ar");
    expect(
      screen.getByRole("heading", { level: 1, name: "أهلاً بك في Masar-X" }),
    ).toBeInTheDocument();
  });

  it("renders dir=rtl in Arabic and dir=ltr in English with headline, body, CTA in order", () => {
    const ar = renderInLocale("ar");
    expect(ar.container.firstElementChild).toHaveAttribute("dir", "rtl");
    expect(
      [...ar.container.firstElementChild!.firstElementChild!.children].map(
        (n) => n.tagName,
      ),
    ).toEqual(["H1", "P", "BUTTON"]);
    ar.unmount();

    const en = renderInLocale("en");
    expect(en.container.firstElementChild).toHaveAttribute("dir", "ltr");
  });

  it("dismisses with the exact CTA and persists the seen flag", () => {
    const { container } = renderInLocale("ar");
    fireEvent.click(screen.getByRole("button", { name: "ابدأ إعداد مسارك" }));
    expect(container).toBeEmptyDOMElement();
    expect(localStorage.getItem(OPENING_SEEN_STORAGE_KEY)).toBe("1");
  });
});
