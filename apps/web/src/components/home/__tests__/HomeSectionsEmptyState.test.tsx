// #574 — the three home sections are the model: loading comes before empty,
// and a failed read gets its own message instead of the empty copy.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { nextIntlMockFactory, setMockIntlLocale } from "@/test/mocks/next-intl";

const { motionState } = vi.hoisted(() => ({ motionState: { reduced: false } }));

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
    useReducedMotion: () => motionState.reduced,
  };
});

vi.mock("next-intl", () => nextIntlMockFactory());

import { SummariesSection } from "../SummariesSection";
import { VideosSection } from "../VideosSection";
import { QuizzesSection } from "../QuizzesSection";

const tHome = (key: string, values?: Record<string, string | number>) =>
  values ? `home.${key} ${JSON.stringify(values)}` : `home.${key}`;

beforeEach(() => {
  motionState.reduced = false;
  setMockIntlLocale("en");
});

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

describe("Home sections list rendering (#574)", () => {
  it("renders summary cards and routes header, card, edit and empty-state clicks", () => {
    const onNavigate = vi.fn();
    const trackSummaryClick = vi.fn();
    const onEditSummary = vi.fn();
    const owned = {
      id: "s-1",
      title: "Owned summary",
      subject: "Math",
      content: "body",
      year: 2026,
      department: "CS",
      avg_rating: 4.5,
      user_id: "u-1",
    };
    const notOwned = {
      id: "s-2",
      title: "Other summary",
      subject: "Biology",
      content: "body",
      year: 2026,
      department: "Bio",
      avg_rating: 0,
      user_id: "u-2",
    };
    const optimistic = {
      id: "s-3",
      title: "Optimistic summary",
      subject: "Math",
      content: "body",
      year: 2026,
      department: "CS",
      avg_rating: null,
      user_id: "u-1",
      isOptimistic: true,
    };

    render(
      <SummariesSection
        {...summariesBase({
          displaySummaries: [owned, notOwned, optimistic],
          onNavigate,
          trackSummaryClick,
          onEditSummary,
          user: { id: "u-1" },
        })}
      />,
    );

    expect(screen.getByText("Owned summary")).toBeInTheDocument();
    expect(screen.getByText("home.uploading")).toBeInTheDocument();

    fireEvent.click(screen.getByText("home.goToSubjects"));
    expect(onNavigate).toHaveBeenCalledWith("subjects");

    fireEvent.click(screen.getByText("Owned summary"));
    expect(trackSummaryClick).toHaveBeenCalledWith("s-1", "trending_click");
    expect(onNavigate).toHaveBeenCalledWith("summaries", "s-1");

    onNavigate.mockClear();
    fireEvent.click(screen.getByTitle("home.editSummary"));
    expect(onEditSummary).toHaveBeenCalledWith(owned);
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Optimistic summary"));
    expect(onNavigate).not.toHaveBeenCalled();

    fireEvent.click(screen.getByText("Other summary"));
    expect(onNavigate).toHaveBeenCalledWith("summaries", "s-2");
  });

  it("routes the empty summaries call to action", () => {
    const onNavigate = vi.fn();
    render(<SummariesSection {...summariesBase({ onNavigate })} />);

    fireEvent.click(screen.getByText("home.goToSubjects"));
    expect(onNavigate).toHaveBeenCalledWith("subjects");
  });

  it("renders video cards and routes header, card and empty-state clicks", () => {
    const onNavigate = vi.fn();
    const videos = [
      {
        id: "v-1",
        title: "Rated video",
        subject: "Math",
        avg_rating: 4.5,
        reviews_count: 3,
        created_at: "2026-12-01T00:00:00Z",
      },
      {
        id: "v-2",
        title: "Unrated video",
        subject: "Biology",
        avg_rating: 0,
        reviews_count: 0,
        created_at: "2026-12-02T00:00:00Z",
      },
    ];

    render(<VideosSection {...videosBase({ displayVideos: videos, onNavigate })} />);

    expect(screen.getByText("Rated video")).toBeInTheDocument();
    expect(screen.getByText('home.reviewsCount {"count":3}')).toBeInTheDocument();
    expect(screen.getByText("home.noReviewsYet")).toBeInTheDocument();

    fireEvent.click(screen.getByText("home.goToSubjects"));
    expect(onNavigate).toHaveBeenCalledWith("subjects");

    fireEvent.click(screen.getByText("Rated video"));
    expect(onNavigate).toHaveBeenCalledWith("subjects", "Math");
  });

  it("routes the empty videos call to action", () => {
    const onNavigate = vi.fn();
    render(<VideosSection {...videosBase({ onNavigate })} />);

    fireEvent.click(screen.getByText("home.goToSubjects"));
    expect(onNavigate).toHaveBeenCalledWith("subjects");
  });

  it("renders quiz cards from parsed JSON, flat columns and fallbacks, and routes clicks", () => {
    const onNavigate = vi.fn();
    const quizzes = [
      {
        id: "q-1",
        title: "Parsed quiz",
        description: JSON.stringify({
          subject: "Math",
          department: "CS",
          year: "2026",
          description: "Algebra blurb",
        }),
      },
      {
        id: "q-2",
        title: "Flat quiz",
        description: "not json",
        subject: "Biology",
        department: "Bio",
        year: "2025",
      },
      {
        id: "q-3",
        title: "Bare quiz",
        description: "{}",
      },
    ];

    render(<QuizzesSection {...quizzesBase({ displayQuizzes: quizzes, onNavigate })} />);

    expect(screen.getByText("Parsed quiz")).toBeInTheDocument();
    expect(screen.getByText("Math")).toBeInTheDocument();
    expect(screen.getByText("2026 - CS")).toBeInTheDocument();
    expect(screen.getByText("Algebra blurb")).toBeInTheDocument();
    expect(screen.getByText("Biology")).toBeInTheDocument();
    expect(screen.getByText("2025 - Bio")).toBeInTheDocument();
    expect(screen.getByText("home.generalSubject")).toBeInTheDocument();

    fireEvent.click(screen.getByText("home.goToExams"));
    expect(onNavigate).toHaveBeenCalledWith("quizzes");

    fireEvent.click(screen.getByText("Parsed quiz"));
    expect(onNavigate).toHaveBeenCalledWith("quiz-play", "q-1");
  });

  it("routes the empty quizzes call to action", () => {
    const onNavigate = vi.fn();
    render(<QuizzesSection {...quizzesBase({ onNavigate })} />);

    fireEvent.click(screen.getByText("home.goToExams"));
    expect(onNavigate).toHaveBeenCalledWith("quizzes");
  });

  it("renders all three sections in RTL with reduced motion", () => {
    motionState.reduced = true;
    setMockIntlLocale("ar");

    render(
      <>
        <SummariesSection
          {...summariesBase({
            displaySummaries: [
              {
                id: "s-1",
                title: "S",
                subject: "Math",
                content: "c",
                year: 2026,
                department: "CS",
                avg_rating: 3,
                user_id: "u-1",
              },
            ],
            user: { id: "u-1" },
            isAdmin: true,
          })}
        />
        <VideosSection
          {...videosBase({
            displayVideos: [
              {
                id: "v-1",
                title: "V",
                subject: "Math",
                avg_rating: 3,
                reviews_count: 1,
                created_at: "2026-12-01T00:00:00Z",
              },
            ],
          })}
        />
        <QuizzesSection
          {...quizzesBase({
            displayQuizzes: [{ id: "q-1", title: "Q", description: "{}" }],
          })}
        />
      </>,
    );

    expect(screen.getByText("S")).toBeInTheDocument();
    expect(screen.getByText("V")).toBeInTheDocument();
    expect(screen.getByText("Q")).toBeInTheDocument();
    expect(document.querySelectorAll('[dir="rtl"]').length).toBeGreaterThanOrEqual(3);
  });
});
