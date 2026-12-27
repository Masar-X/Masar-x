import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

const { hookState, actions } = vi.hoisted(() => ({
  hookState: {
    catalog: [] as Array<{
      id: string;
      name: string;
      name_en: string | null;
      level: number | null;
      semester: number | null;
      show_on_home: boolean;
    }>,
    catalogLoading: false,
    added: [] as Array<{ id: string; subject_id: string; tag: string | null }>,
    hidden: [] as Array<{ id: string; subject_id: string; tag: string | null }>,
    effectiveSubjects: [] as Array<{ subject_id: string; name: string; name_en: string | null }>,
    isError: false,
  },
  actions: { addSubject: vi.fn(), undo: vi.fn() },
}));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: () => ({
    subjects: hookState.catalog,
    loading: hookState.catalogLoading,
  }),
}));

vi.mock("@/hooks/useUserAcademic", () => ({
  useUserAcademic: () => ({ userLevel: 2 }),
}));

vi.mock("@/hooks/useSubjectOverrides", () => ({
  useSubjectOverrides: () => ({
    added: hookState.added,
    hidden: hookState.hidden,
    bySubject: new Map(),
    effectiveSubjects: hookState.effectiveSubjects,
    addSubject: actions.addSubject,
    undo: actions.undo,
    isSaving: false,
    isError: hookState.isError,
  }),
}));

vi.mock("next-intl", () => nextIntlMockFactory());

import { SubjectOverridesPanel } from "../SubjectOverridesPanel";

function subject(id: string, name: string, level = 2) {
  return { id, name, name_en: name, level, semester: 1, show_on_home: true };
}

beforeEach(() => {
  setMockIntlLocale("en");
  hookState.catalog = [subject("s-1", "Math"), subject("s-3", "Physics")];
  hookState.catalogLoading = false;
  hookState.added = [];
  hookState.hidden = [];
  hookState.effectiveSubjects = [
    { subject_id: "s-1", name: "Math", name_en: "Math" },
  ];
  hookState.isError = false;
  actions.addSubject.mockReset();
  actions.undo.mockReset();
});

describe("SubjectOverridesPanel (#530)", () => {
  it("offers only subjects outside the effective list and at the student's level", () => {
    hookState.catalog = [
      subject("s-1", "Math"),
      subject("s-3", "Physics"),
      subject("s-9", "Other level", 3),
    ];
    render(<SubjectOverridesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "subjects.overrides.addAction" }));
    expect(screen.getByRole("option", { name: "Physics" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "Math" })).toBeNull();
    expect(screen.queryByRole("option", { name: "Other level" })).toBeNull();
  });

  it("states an empty catalog instead of rendering a blank list", () => {
    hookState.catalog = [];
    render(<SubjectOverridesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "subjects.overrides.addAction" }));
    expect(screen.getByText("subjects.overrides.dialog.emptyCatalog")).toBeTruthy();
  });

  it("states no results for a filter that matches nothing", () => {
    render(<SubjectOverridesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "subjects.overrides.addAction" }));
    fireEvent.change(screen.getByLabelText("subjects.overrides.dialog.searchLabel"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("subjects.overrides.dialog.noResults")).toBeTruthy();
  });

  it("adds the picked subject with the chosen tag", () => {
    render(<SubjectOverridesPanel />);
    fireEvent.click(screen.getByRole("button", { name: "subjects.overrides.addAction" }));
    fireEvent.click(screen.getByRole("option", { name: "Physics" }));
    fireEvent.click(screen.getByLabelText("subjects.overrides.tags.summer"));
    fireEvent.click(screen.getByRole("button", { name: "subjects.overrides.dialog.confirm" }));
    expect(actions.addSubject).toHaveBeenCalledWith("s-3", "summer");
  });

  it("badges an added subject and gives a hidden one a way back", () => {
    hookState.added = [{ id: "o-1", subject_id: "s-3", tag: "retake" }];
    hookState.hidden = [{ id: "o-2", subject_id: "s-1", tag: null }];
    render(<SubjectOverridesPanel />);
    expect(screen.getByText("Physics")).toBeTruthy();
    expect(screen.getByText("subjects.overrides.tags.retake")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", {
        name: "subjects.overrides.restoreHidden {\"name\":\"Math\"}",
      }),
    );
    expect(actions.undo).toHaveBeenCalledWith("hide", "s-1");
  });

  it("reports a failed read instead of an empty panel", () => {
    hookState.isError = true;
    render(<SubjectOverridesPanel />);
    expect(screen.getByRole("status").textContent).toBe("subjects.overrides.error");
  });
});
