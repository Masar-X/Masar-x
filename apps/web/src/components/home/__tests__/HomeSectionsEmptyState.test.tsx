// #574 — the three home sections are the model: loading comes before empty,
// and a failed read gets its own message instead of the empty copy.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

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

vi.mock("next-intl", () => nextIntlMockFactory());

import { SummariesSection } from "../SummariesSection";
import { VideosSection } from "../VideosSection";
import { QuizzesSection } from "../QuizzesSection";

const tHome = (key: string) => `home.${key}`;

const summariesBase = (over: Record<string, unknown> = {}) => ({
  loading: false,
  subjectsLoading: false,
  isError: false,
  displaySummaries: [],
  tHome,
  onNavigate: vi.fn(),
  trackSummaryClick: vi.fn(),
  user: null,
  isAdmin: false,
  onEditSummary: vi.fn(),
  ...over,
});

const videosBase = (over: Record<string, unknown> = {}) => ({
  loading: false,
  subjectsLoading: false,
  isError: false,
  displayVideos: [],
  tHome,
  onNavigate: vi.fn(),
  ...over,
});

const quizzesBase = (over: Record<string, unknown> = {}) => ({
  loading: false,
  subjectsLoading: false,
  isError: false,
  displayQuizzes: [],
  tHome,
  onNavigate: vi.fn(),
  ...over,
});

describe("Home summaries section empty-state guards (#574)", () => {
  it("hides the empty state while loading", () => {
    render(<SummariesSection {...summariesBase({ loading: true })} />);
    expect(screen.queryByText("home.noFavoriteSummaries")).not.toBeInTheDocument();
  });

  it("shows its own error message instead of the empty state on error", () => {
    render(<SummariesSection {...summariesBase({ isError: true })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("home.loadError");
    expect(screen.queryByText("home.noFavoriteSummaries")).not.toBeInTheDocument();
  });

  it("shows the empty state after a settled, empty success", () => {
    render(<SummariesSection {...summariesBase()} />);
    expect(screen.getByText("home.noFavoriteSummaries")).toBeInTheDocument();
  });
});

describe("Home videos section empty-state guards (#574)", () => {
  it("hides the empty state while loading", () => {
    render(<VideosSection {...videosBase({ subjectsLoading: true })} />);
    expect(screen.queryByText("home.goToSubjectsDescription")).not.toBeInTheDocument();
  });

  it("shows its own error message instead of the empty state on error", () => {
    render(<VideosSection {...videosBase({ isError: true })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("home.loadError");
    expect(screen.queryByText("home.goToSubjectsDescription")).not.toBeInTheDocument();
  });

  it("shows the empty state after a settled, empty success", () => {
    render(<VideosSection {...videosBase()} />);
    expect(screen.getByText("home.goToSubjectsDescription")).toBeInTheDocument();
  });
});

describe("Home quizzes section empty-state guards (#574)", () => {
  it("hides the empty state while loading", () => {
    render(<QuizzesSection {...quizzesBase({ loading: true })} />);
    expect(screen.queryByText("home.goToExamsDescription")).not.toBeInTheDocument();
  });

  it("shows its own error message instead of the empty state on error", () => {
    render(<QuizzesSection {...quizzesBase({ isError: true })} />);
    expect(screen.getByRole("alert")).toHaveTextContent("home.loadError");
    expect(screen.queryByText("home.goToExamsDescription")).not.toBeInTheDocument();
  });

  it("shows the empty state after a settled, empty success", () => {
    render(<QuizzesSection {...quizzesBase()} />);
    expect(screen.getByText("home.goToExamsDescription")).toBeInTheDocument();
  });
});
