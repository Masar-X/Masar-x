// #542 — the lecture detail view must show a loading state, not the
// "no explanation content" empty copy, while the lecture content is loading.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("@/lib/metrics-client", () => ({ trackFileDownload: vi.fn() }));

import { LectureExplanationSection } from "../lecture-detail/LectureExplanationSection";

const baseProps = {
  explanationItems: [],
  isError: false,
  completedContent: new Set<string>(),
  locale: "en",
  user: null,
  isAdmin: false,
  onAddVideo: () => {},
  onAddFile: () => {},
  onToggleProgress: () => {},
  onViewContent: () => {},
  title: "Explanations and Lessons",
  videoLabel: "Video",
  fileLabel: "File",
  noContentLabel: "No explanation content available for this lecture yet.",
  loadingLabel: "Loading explanation content...",
  errorLabel: "Could not load this lecture's content. Try again in a moment.",
  viewContentLabel: "View Content",
  contentTypeVideoLabel: "Video",
  contentTypeSummaryLabel: "Summary",
  contentTypeFileLabel: "File",
  liveTag: "LIVE",
  markLessonAsCompletedLabel: "Mark lesson as completed",
  unmarkLessonCompletedLabel: "Unmark lesson as completed",
  mustLoginErrorLabel: "You must log in first to track your progress",
};

describe("LectureExplanationSection", () => {
  it("shows the loading state instead of the empty copy while loading", () => {
    render(<LectureExplanationSection {...baseProps} isLoading />);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Loading explanation content...",
    );
    expect(
      screen.queryByText("No explanation content available for this lecture yet."),
    ).not.toBeInTheDocument();
  });

  it("shows the error message instead of the empty copy when the read failed", () => {
    render(
      <LectureExplanationSection
        {...baseProps}
        isLoading={false}
        isError
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load this lecture's content. Try again in a moment.",
    );
    expect(
      screen.queryByText("No explanation content available for this lecture yet."),
    ).not.toBeInTheDocument();
  });

  it("shows the honest empty state once loading finishes with no items", () => {
    render(<LectureExplanationSection {...baseProps} isLoading={false} />);
    expect(
      screen.getByText("No explanation content available for this lecture yet."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("renders lecture content once loaded", () => {
    render(
      <LectureExplanationSection
        {...baseProps}
        isLoading={false}
        explanationItems={[
          {
            id: "v1",
            title: "Partial fractions",
            url: "https://www.youtube.com/watch?v=abc12345678",
            created_at: "2026-01-01T00:00:00Z",
            type: "video",
          },
        ]}
      />,
    );
    expect(screen.getByText("Partial fractions")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View Content" })).toBeInTheDocument();
  });
});
