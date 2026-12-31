// #574 — /subjects empty-state guards.
// The page's catalog read and the grid's own read used to be two different
// reads: a pending page read handed the grid an empty list while the grid's
// settled second read turned its loading flag off, so the page painted
// "No subjects" while it was still loading. These cases pin the single-read
// contract and the error/fallback states.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

type SubjectLike = {
  id: string;
  name: string;
  name_en?: string | null;
  show_on_home: boolean;
  isOptimistic?: boolean;
};

type SubjectsResult = {
  subjects: SubjectLike[];
  loading: boolean;
  isError: boolean;
};

const { state } = vi.hoisted(() => ({
  state: {
    catalog: { subjects: [], loading: true, isError: false } as SubjectsResult,
    scoped: { subjects: [], loading: false, isError: false } as SubjectsResult,
    calls: [] as Array<{ allLevels?: boolean } | undefined>,
    auth: { user: null as { id: string } | null, isAdmin: false },
    overrides: {
      effectiveSubjects: [] as Array<{ subject_id: string }>,
      bySubject: new Map<string, { action: string }>(),
      hideSubject: async () => {},
      isSaving: false,
      loading: false,
      isError: false,
      refetch: async () => {},
    },
  },
}));

vi.mock("framer-motion", async () => {
  const React = await import("react");
  const MOTION_PROPS = new Set([
    "initial",
    "animate",
    "exit",
    "variants",
    "transition",
    "whileHover",
    "whileTap",
    "whileInView",
    "viewport",
    "layout",
    "drag",
    "dragConstraints",
  ]);
  const make = (tag: string) =>
    React.forwardRef(function MotionMock(
      props: { children?: ReactNode } & Record<string, unknown>,
      ref,
    ) {
      const { children, ...rest } = props;
      const domProps = Object.fromEntries(
        Object.entries(rest).filter(([k]) => !MOTION_PROPS.has(k)),
      );
      return React.createElement(tag, { ...domProps, ref }, children);
    });
  return {
    motion: new Proxy({}, { get: (_t, tag: string) => make(tag) }),
    useReducedMotion: () => false,
  };
});

vi.mock("next-intl", () => ({
  useLocale: () => "ar",
  useTranslations:
    (ns: string) =>
    (key: string) =>
      `${ns}.${key}`,
}));

vi.mock("@/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => state.auth,
}));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: (params?: { allLevels?: boolean }) => {
    state.calls.push(params);
    return params?.allLevels ? state.catalog : state.scoped;
  },
}));

vi.mock("@/hooks/useSubjectOverrides", () => ({
  useSubjectOverrides: () => state.overrides,
}));

vi.mock("@/components/subjects/SubjectOverridesPanel", () => ({
  SubjectOverridesPanel: () => null,
}));

import SubjectsPage from "../page";

beforeEach(() => {
  state.catalog = { subjects: [], loading: true, isError: false };
  state.scoped = { subjects: [], loading: false, isError: false };
  state.calls = [];
  state.auth = { user: null, isAdmin: false };
  state.overrides = {
    effectiveSubjects: [],
    bySubject: new Map(),
    hideSubject: async () => {},
    isSaving: false,
    loading: false,
    isError: false,
    refetch: async () => {},
  };
});

describe("SubjectsPage empty-state guards (#574)", () => {
  it("shows skeletons, not the empty state, when the page read is pending even if a second read would settle empty", () => {
    state.catalog = { subjects: [], loading: true, isError: false };
    state.scoped = { subjects: [], loading: false, isError: false };

    render(<SubjectsPage />);

    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
    expect(document.querySelectorAll(".grid .modern-card").length).toBe(8);
    // The grid is given the page's list, so it never starts its own read.
    expect(state.calls).toEqual([{ allLevels: true }]);
  });

  it("shows the error message instead of the empty state when the page read failed", () => {
    state.catalog = { subjects: [], loading: false, isError: true };

    render(<SubjectsPage />);

    expect(screen.getByRole("alert")).toHaveTextContent("subjects.loadError");
    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
  });

  it("shows the empty state after a settled, empty success", () => {
    state.catalog = { subjects: [], loading: false, isError: false };

    render(<SubjectsPage />);

    expect(screen.getByText("subjects.emptyAcademicTitle")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("names the catalog fallback when the derived list failed instead of showing an empty grid", () => {
    state.auth = { user: { id: "u-1" }, isAdmin: false };
    state.catalog = {
      subjects: [
        { id: "s-1", name: "رياضيات", name_en: "Math", show_on_home: true },
      ],
      loading: false,
      isError: false,
    };
    state.overrides = {
      ...state.overrides,
      loading: false,
      isError: true,
      effectiveSubjects: [],
    };

    render(<SubjectsPage />);

    expect(screen.getByText("subjects.derivedUnavailable")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /رياضيات/ })).toBeInTheDocument();
    expect(screen.queryByText("subjects.emptyAcademicTitle")).not.toBeInTheDocument();
  });
});
