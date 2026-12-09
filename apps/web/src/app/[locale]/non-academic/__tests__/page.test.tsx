import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

// The /non-academic catalog is a second copy of the TRW landing screen and is
// the route the sidebar and /trw/redeem actually push to, so it has to read
// the same as /trw in both locales. The namespace-echo mock returns
// `trw.<key>`, which makes any surviving literal visible to the assertions.
const { membershipState, categoriesState, routerReplace } = vi.hoisted(() => ({
  membershipState: { data: undefined as unknown, isLoading: true },
  categoriesState: { data: [] as unknown[], isLoading: false },
  routerReplace: vi.fn(),
}));

vi.mock("next-intl", () => nextIntlMockFactory());

vi.mock("@/hooks/trw/useTRWMembership", () => ({
  default: () => membershipState,
}));

vi.mock("@/hooks/trw/useTRWCategories", () => ({
  default: () => categoriesState,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: routerReplace }),
}));

vi.mock("@/components/trw/TRWAccessGate", () => ({
  TRWAccessGate: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

import NonAcademicPage from "../page";

beforeEach(() => {
  setMockIntlLocale("ar");
  membershipState.data = undefined;
  membershipState.isLoading = true;
  categoriesState.data = [];
  categoriesState.isLoading = false;
  routerReplace.mockReset();
});

describe("non-academic catalog i18n", () => {
  it("shows the authenticating state through the trw namespace", () => {
    render(<NonAcademicPage />);

    expect(screen.getByText("trw.auth.checking")).toBeInTheDocument();
    expect(screen.queryByText("Authenticating...")).toBeNull();
  });

  it("renders the header and empty state through the trw namespace", async () => {
    membershipState.isLoading = false;
    membershipState.data = { id: "m1" };

    render(<NonAcademicPage />);

    await waitFor(() =>
      expect(screen.getByText("trw.landing.title")).toBeInTheDocument(),
    );
    expect(screen.getByText("trw.landing.subtitle")).toBeInTheDocument();
    expect(screen.getByText("trw.emptyCategories")).toBeInTheDocument();
    expect(screen.queryByText("MONEY MAKING IS A SKILL")).toBeNull();
    expect(
      screen.queryByText("Here you will teach you how to master it"),
    ).toBeNull();
    expect(screen.queryByText("No categories available yet.")).toBeNull();
  });

  it("translates the category card fallback and browse label", async () => {
    membershipState.isLoading = false;
    membershipState.data = { id: "m1" };
    categoriesState.data = [
      { id: "cat-1", slug: "freelancing", name: "Freelancing", description: null },
    ];

    render(<NonAcademicPage />);

    await waitFor(() =>
      expect(screen.getByText("trw.categoryFallback")).toBeInTheDocument(),
    );
    expect(screen.getByText("Freelancing")).toBeInTheDocument();
    expect(screen.getByText("trw.browseCourses")).toBeInTheDocument();
    expect(
      screen.queryByText("Access premium training materials."),
    ).toBeNull();
    expect(screen.queryByText("Browse Courses")).toBeNull();
  });

  it("shows the denied state and redirects non-members", async () => {
    membershipState.isLoading = false;
    membershipState.data = null;

    render(<NonAcademicPage />);

    await waitFor(() =>
      expect(screen.getByText("trw.auth.denied")).toBeInTheDocument(),
    );
    expect(screen.getByText("trw.auth.deniedBody")).toBeInTheDocument();
    expect(routerReplace).toHaveBeenCalledWith("/");
    expect(screen.queryByText("Access Denied")).toBeNull();
  });
});
