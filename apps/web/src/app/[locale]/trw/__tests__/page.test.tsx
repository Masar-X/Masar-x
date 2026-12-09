import { type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

const { categoriesState } = vi.hoisted(() => ({
  categoriesState: {
    data: undefined as
      | Array<{ id: string; slug: string; name: string; description?: string }>
      | undefined,
    isLoading: false,
  },
}));

vi.mock("@/hooks/trw/useTRWCategories", () => ({
  default: () => categoriesState,
}));
vi.mock("@/components/trw/TRWAccessGate", () => ({
  TRWAccessGate: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("next-intl", () => nextIntlMockFactory());

import TRWLandingPage from "../page";

beforeEach(() => {
  categoriesState.data = undefined;
  categoriesState.isLoading = false;
});

describe("TRWLandingPage", () => {
  it("renders localized headings, fallback description, and card CTA via trw namespace", () => {
    categoriesState.data = [
      { id: "c1", slug: "trading", name: "Trading" },
    ];
    render(<TRWLandingPage />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("trw.landing.title");
    expect(screen.getByText("trw.landing.subtitle")).toBeInTheDocument();
    expect(screen.getByText("trw.categoryFallback")).toBeInTheDocument();
    expect(screen.getByText("trw.browseCourses")).toBeInTheDocument();
    expect(screen.queryByText("MONEY MAKING IS A SKILL")).toBeNull();
    expect(screen.queryByText("Browse Courses")).toBeNull();
  });

  it("renders the localized empty state when no categories exist", () => {
    categoriesState.data = [];
    render(<TRWLandingPage />);

    expect(screen.getByText("trw.emptyCategories")).toBeInTheDocument();
    expect(screen.queryByText("No categories available yet.")).toBeNull();
  });
});
