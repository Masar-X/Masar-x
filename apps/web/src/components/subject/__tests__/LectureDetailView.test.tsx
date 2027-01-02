// #574 — the lecture detail view must take the content read's loading and
// error state and use it: no section may paint its empty copy while the read
// is pending or after it failed.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";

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

vi.mock("@/lib/metrics-client", () => ({ trackFileDownload: vi.fn() }));
vi.mock("next-intl", () => ({
  useLocale: () => "en",
  useTranslations: () => (key: string) => `subjectPage.${key}`,
}));

import { LectureDetailView } from "../LectureDetailView";

const baseProps = (over: Record<string, unknown> = {}) => ({
  isRTL: false,
  locale: "en",
  isAdmin: false,
  user: null,
  subjectName: "Math",
  selectedLecture: {
    key: "ch-1",
    label: "Chapter 1",
    order: 1,
    counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
  },
  explanationItems: [],
  homeworkItems: [],
  examItems: [],
  contentLoading: false,
  contentError: false,
  activeVideoUrl: null,
  activeVideoTitle: null,
  isTheatreMode: false,
  completedContent: new Set<string>(),
  tSubjectPage: (key: string) => `subjectPage.${key}`,
  getYouTubeId: () => null,
  onBackToSubjects: vi.fn(),
  onBackToLectures: vi.fn(),
  onToggleTheatreMode: vi.fn(),
  onCloseVideo: vi.fn(),
  onToggleProgress: vi.fn(),
  onViewContent: vi.fn(),
  onAddVideo: vi.fn(),
  onAddFile: vi.fn(),
  onAddExam: vi.fn(),
  ...over,
});

describe("LectureDetailView empty-state guards (#574)", () => {
  it("shows loading states, not empty states, while lecture content is pending", () => {
    render(<LectureDetailView {...baseProps({ contentLoading: true })} />);

    expect(screen.queryByText("subjectPage.noExplanationContent")).not.toBeInTheDocument();
    expect(screen.queryByText("subjectPage.noExams")).not.toBeInTheDocument();
    expect(screen.getByText("subjectPage.loadingContent")).toBeInTheDocument();
    expect(screen.getByText("subjectPage.loadingExams")).toBeInTheDocument();
  });

  it("shows the content error messages, not empty states, when the read failed", () => {
    render(<LectureDetailView {...baseProps({ contentError: true })} />);

    expect(screen.queryByText("subjectPage.noExplanationContent")).not.toBeInTheDocument();
    expect(screen.queryByText("subjectPage.noExams")).not.toBeInTheDocument();
    expect(screen.getAllByText("subjectPage.contentLoadError")).toHaveLength(2);
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });

  it("shows the empty states only after a settled, empty success", () => {
    render(<LectureDetailView {...baseProps()} />);

    expect(screen.getByText("subjectPage.noExplanationContent")).toBeInTheDocument();
    expect(screen.getByText("subjectPage.noExams")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
