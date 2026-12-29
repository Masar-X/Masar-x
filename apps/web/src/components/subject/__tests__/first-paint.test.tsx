// #544 — subject and lecture surfaces must be visible on the very first paint.
// The entrance animations used to start at opacity 0 (framer-motion hidden
// variant), so server-rendered content was invisible until hydration finished.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

vi.mock("next-intl", () => nextIntlMockFactory());
vi.mock("@/lib/metrics-client", () => ({
  trackFileDownload: vi.fn(),
  pingActiveUser: vi.fn(),
}));

import { SubjectDashboard } from "../SubjectDashboard";
import { LectureDetailView } from "../LectureDetailView";

function hiddenNodes(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>("[style]")].filter((el) => {
    const style = el.getAttribute("style") ?? "";
    return /(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|$)/.test(style);
  });
}

function hasOpacityZeroInHtml(html: string): boolean {
  return /style="[^"]*(?:^|;)\s*opacity\s*:\s*0(?:\.0+)?\s*(?:;|")/.test(html);
}

const tSubjectPage = (key: string) => `subjectPage.${key}`;

const dashboardProps = {
  isRTL: false,
  isAdmin: false,
  normalizedSubjectName: "Calculus One",
  dashboardData: {
    name: "Calculus One",
    professor: "Dr. X",
    description: "Limits and derivatives",
    progress: 0,
    schedule: "Sun 10:00",
    nextLecture: "Room 5",
    totalLectures: "0/0",
  },
  lectureIndex: [
    {
      key: "lec-1",
      label: "Lecture 1",
      order: 1,
      counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
    },
  ],
  exams: [],
  tSubjectPage,
  onBackToSubjects: () => {},
  onEditSubject: () => {},
  onAddLecture: () => {},
  onAddExam: () => {},
  onPlayExam: () => {},
  onSelectLecture: () => {},
};

const lectureDetailProps = {
  isRTL: false,
  locale: "en",
  isAdmin: false,
  user: null,
  subjectName: "Calculus One",
  selectedLecture: {
    key: "lec-1",
    label: "Lecture 1",
    order: 1,
    counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
  },
  explanationItems: [],
  homeworkItems: [],
  examItems: [],
  activeVideoUrl: null,
  activeVideoTitle: null,
  isTheatreMode: false,
  completedContent: new Set<string>(),
  tSubjectPage,
  getYouTubeId: () => null,
  onBackToSubjects: () => {},
  onBackToLectures: () => {},
  onToggleTheatreMode: () => {},
  onCloseVideo: () => {},
  onToggleProgress: () => {},
  onViewContent: () => {},
  onAddVideo: () => {},
  onAddFile: () => {},
  onAddExam: () => {},
};

describe("#544 first-paint visibility", () => {
  it("paints the subject dashboard without an opacity-0 entrance state", () => {
    const html = renderToString(<SubjectDashboard {...dashboardProps} />);
    expect(hasOpacityZeroInHtml(html)).toBe(false);

    const { container } = render(<SubjectDashboard {...dashboardProps} />);

    expect(screen.getByText("subjectPage.lecturesList")).toBeInTheDocument();
    expect(screen.getByText("Lecture 1")).toBeInTheDocument();
    expect(hiddenNodes(container)).toHaveLength(0);
  });

  it("paints the lecture detail view without an opacity-0 entrance state", () => {
    const html = renderToString(<LectureDetailView {...lectureDetailProps} />);
    expect(hasOpacityZeroInHtml(html)).toBe(false);

    const { container } = render(<LectureDetailView {...lectureDetailProps} />);

    expect(screen.getByRole("heading", { level: 1, name: "Lecture 1" })).toBeInTheDocument();
    expect(hiddenNodes(container)).toHaveLength(0);
  });
});
