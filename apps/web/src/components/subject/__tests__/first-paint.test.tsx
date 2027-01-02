// #544 — subject and lecture surfaces must be visible on the very first paint.
// The entrance animations used to start at opacity 0 (framer-motion hidden
// variant), so server-rendered content was invisible until hydration finished.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

vi.mock("next-intl", () => nextIntlMockFactory());
vi.mock("@/lib/metrics-client", () => ({
  trackFileDownload: vi.fn(),
  pingActiveUser: vi.fn(),
}));

import { SubjectDashboard } from "../SubjectDashboard";
import { LectureDetailView } from "../LectureDetailView";
import type { ContentItem } from "../lecture-detail/types";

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
  contentLoading: false,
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

  it("paints the lecture hero and loading status while contentLoading is true", () => {
    const loadingProps = { ...lectureDetailProps, contentLoading: true };
    const html = renderToString(<LectureDetailView {...loadingProps} />);
    expect(hasOpacityZeroInHtml(html)).toBe(false);

    const { container } = render(<LectureDetailView {...loadingProps} />);

    expect(screen.getByRole("heading", { level: 1, name: "Lecture 1" })).toBeInTheDocument();
    // #574: the explanation and exams sections each expose a loading status,
    // so assert on the explanation loading region specifically.
    const statuses = screen.getAllByRole("status");
    expect(
      statuses.some((status) => status.textContent?.includes("subjectPage.loadingContent")),
    ).toBe(true);
    expect(hiddenNodes(container)).toHaveLength(0);
  });

  it("paints populated RTL admin dashboard cards without opacity-0 states", () => {
    const onSelectLecture = vi.fn();
    const { container } = render(
      <SubjectDashboard
        {...dashboardProps}
        isRTL
        isAdmin
        dashboardData={{
          ...dashboardProps.dashboardData,
          professor: "Dr. Sara",
          professorAr: "أ.د. سارة",
          professorGender: "female",
          descriptionAr: "مقدمة في التفاضل",
        }}
        lectureIndex={[
          {
            key: "lec-1",
            label: "Lecture 1",
            order: 1,
            counts: { summaries: 2, videos: 1, files: 1, exams: 1 },
          },
        ]}
        onSelectLecture={onSelectLecture}
      />,
    );

    expect(screen.getByText("أ.د. سارة")).toBeInTheDocument();
    expect(screen.getByText("subjectPage.editSubject")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Lecture 1/ }));
    expect(onSelectLecture).toHaveBeenCalledWith("lec-1");
    expect(hiddenNodes(container)).toHaveLength(0);
  });

  it("paints populated lecture sections, progress toggles, and video player visibly", () => {
    const onToggleProgress = vi.fn();
    const onViewContent = vi.fn();
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    const videoItem: ContentItem = {
      id: "vid-1",
      title: "Intro Video",
      url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      created_at: "2026-01-01T00:00:00Z",
      type: "video",
    };
    const fileItem: ContentItem = {
      id: "file-1",
      title: "Lecture Notes",
      file_url: "https://example.com/notes.pdf",
      created_at: "2026-01-02T00:00:00Z",
      type: "file",
    };
    const hwItem: ContentItem = {
      id: "hw-1",
      title: "Homework 1",
      file_url: "https://example.com/hw1.pdf",
      created_at: "2026-01-03T00:00:00Z",
      type: "file",
    };
    const examItem: ContentItem = {
      id: "exam-1",
      title: "Quiz 1",
      created_at: "2026-01-04T00:00:00Z",
      type: "quiz",
    };

    const { container, rerender } = render(
      <LectureDetailView
        {...lectureDetailProps}
        isRTL
        isAdmin
        user={{ id: "u-1" }}
        explanationItems={[videoItem, fileItem]}
        homeworkItems={[hwItem]}
        examItems={[examItem]}
        activeVideoUrl={videoItem.url ?? null}
        activeVideoTitle={videoItem.title}
        completedContent={new Set(["vid-1", "hw-1", "exam-1"])}
        getYouTubeId={() => "dQw4w9WgXcQ"}
        onToggleProgress={onToggleProgress}
        onViewContent={onViewContent}
      />,
    );

    expect(screen.getAllByText("Intro Video")).toHaveLength(2);
    expect(screen.getByText("Homework 1")).toBeInTheDocument();
    expect(screen.getByText("Quiz 1")).toBeInTheDocument();
    // Completed checkmark buttons mount a decorative opacity-0 sparkle pulse overlay.
    expect(
      hiddenNodes(container).filter(
        (el) => !el.className.includes("bg-emerald-400/20"),
      ),
    ).toHaveLength(0);

    const unmarkButtons = screen.getAllByTitle("subjectPage.unmarkCompleted");
    expect(unmarkButtons).toHaveLength(2);
    fireEvent.click(unmarkButtons[0]);
    expect(onToggleProgress).toHaveBeenCalledWith("hw-1");
    fireEvent.click(unmarkButtons[1]);
    expect(onToggleProgress).toHaveBeenCalledWith("exam-1");
    fireEvent.click(screen.getByText("subjectPage.startChallenge"));
    expect(onViewContent).toHaveBeenCalledWith(examItem);
    fireEvent.click(screen.getByText("subjectPage.downloadHomework"));
    expect(openSpy).toHaveBeenCalledWith(hwItem.file_url, "_blank", "noopener,noreferrer");

    // Verify theatre mode + non-YouTube video branch
    rerender(
      <LectureDetailView
        {...lectureDetailProps}
        explanationItems={[fileItem]}
        homeworkItems={[{ ...hwItem, id: "hw-2" }]}
        examItems={[{ ...examItem, id: "exam-2" }]}
        activeVideoUrl="https://example.com/clip.mp4"
        activeVideoTitle="Direct Clip"
        isTheatreMode
        completedContent={new Set()}
        getYouTubeId={() => null}
      />,
    );

    expect(screen.getByText("Direct Clip")).toBeInTheDocument();
    expect(screen.getByTitle("subjectPage.exitTheatreMode")).toBeInTheDocument();
    openSpy.mockRestore();
  });
});
