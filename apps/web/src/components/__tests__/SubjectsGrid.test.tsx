import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const { subjectsState } = vi.hoisted(() => ({
  subjectsState: {
    subjects: [] as Array<{ id: string; name: string; name_en?: string | null; show_on_home: boolean; isOptimistic?: boolean }>,
    loading: true,
    isError: false,
    calls: 0,
  },
}));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: (params?: Record<string, unknown>) => {
    subjectsState.calls += 1;
    (subjectsState as { lastParams?: unknown }).lastParams = params;
    return subjectsState;
  },
}));
vi.mock("next-intl", () => ({
  useLocale: () => "ar",
  useTranslations:
    (ns: string) =>
    (key: string) =>
      `${ns}.${key}`,
}));
// SubjectsGrid imports the locale-aware router from @/navigation, whose
// real module is next-intl's createNavigation — its internal bare
// `next/navigation` import cannot be resolved from the hoisted package
// under vitest 5 on win32. Mock the surface SubjectsGrid uses.
vi.mock("@/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

import { SubjectsGrid } from "../SubjectsGrid";

beforeEach(() => {
  subjectsState.subjects = [];
  subjectsState.loading = true;
  subjectsState.isError = false;
  subjectsState.calls = 0;
});

describe("SubjectsGrid", () => {
  it("renders 8 skeletons while loading", () => {
    render(<SubjectsGrid />);
    expect(screen.queryAllByRole("button").length).toBe(0);
    expect(document.querySelectorAll(".modern-card").length).toBe(8);
  });

  it("renders one card per subject with locale-aware names", async () => {
    subjectsState.loading = false;
    subjectsState.subjects = [
      { id: "s1", name: "رياضيات", name_en: "Math", show_on_home: true },
      { id: "s2", name: "فيزياء", name_en: "Physics", show_on_home: true },
    ];
    render(<SubjectsGrid />);
    await waitFor(() => expect(screen.getByRole("button", { name: /رياضيات/ })).toBeDefined());
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("showOnlyOnHome filters out non-featured subjects", () => {
    subjectsState.loading = false;
    subjectsState.subjects = [
      { id: "s1", name: "A", show_on_home: true },
      { id: "s2", name: "B", show_on_home: false },
    ];
    render(<SubjectsGrid showOnlyOnHome />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    // Contract B (spec 015, post-TRW-refactor): the academic-only grid no
    // longer forwards is_academic to the hook — TRW lives on /non-academic.
    expect((subjectsState as { lastParams?: unknown }).lastParams).toBeUndefined();
  });

  it("optimistic subjects render disabled without click", async () => {
    subjectsState.loading = false;
    subjectsState.subjects = [
      { id: "opt-1", name: "جديد", show_on_home: true, isOptimistic: true },
    ];
    const onClick = vi.fn();
    render(<SubjectsGrid onSubjectClick={onClick} />);
    const btn = await screen.findByRole("button");
    expect(btn.className).toContain("cursor-not-allowed");
  });

  it("uses the given list's loading state instead of starting a second read", () => {
    // The /subjects page passes its own list and state; the grid must not
    // issue a second read whose settled result contradicts the page's read.
    render(<SubjectsGrid subjects={[]} loading isError={false} />);
    expect(subjectsState.calls).toBe(0);
    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
    expect(document.querySelectorAll(".modern-card").length).toBe(8);
  });

  it("shows its own error message instead of the empty state when the read failed", () => {
    render(<SubjectsGrid subjects={[]} loading={false} isError />);
    expect(screen.getByRole("alert")).toHaveTextContent("subjects.loadError");
    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
  });

  it("shows the empty state only after a settled, empty success", () => {
    render(<SubjectsGrid subjects={[]} loading={false} isError={false} />);
    expect(screen.getByText("subjects.emptyAcademicTitle")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("reports a failed own read as an error instead of an empty catalog", () => {
    subjectsState.loading = false;
    subjectsState.isError = true;
    render(<SubjectsGrid />);
    expect(screen.getByRole("alert")).toHaveTextContent("subjects.loadError");
    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
  });
});
