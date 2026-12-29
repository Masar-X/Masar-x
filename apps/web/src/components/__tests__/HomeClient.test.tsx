import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

/**
 * The home feed gates three sections on one set of subject names: the approved
 * summaries, the top videos and the quizzes. Before this test that set came
 * only from the derived effective-subject read, so when the read failed — which
 * is what a database without migration 20261227130000 looks like — every
 * section emptied. The subjects page got a catalog fallback in #551; home did
 * not. These cases pin the fallback and make sure it did not turn the gate off.
 */

const { hookState } = vi.hoisted(() => ({
  hookState: {
    user: { id: "user-1" } as { id: string } | null,
    isAdmin: false,
    effective: [] as Array<{ name: string; show_on_home: boolean }>,
    effectiveLoading: false,
    effectiveFailed: false,
    catalog: [] as Array<{ name: string; show_on_home: boolean | null }>,
    catalogLoading: false,
    summaries: [] as Array<Record<string, unknown>>,
    videos: [] as Array<Record<string, unknown>>,
    quizzes: [] as Array<Record<string, unknown>>,
  },
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: hookState.user, isAdmin: hookState.isAdmin }),
}));

vi.mock("@/hooks/useEffectiveSubjects", () => ({
  useEffectiveSubjects: () => ({
    subjects: hookState.effective,
    loading: hookState.effectiveLoading,
    isError: hookState.effectiveFailed,
  }),
}));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: () => ({
    subjects: hookState.catalog,
    loading: hookState.catalogLoading,
  }),
}));

vi.mock("@/hooks/useSummaries", () => ({
  useSummaries: () => ({
    summaries: hookState.summaries,
    editSummary: vi.fn(),
    loading: false,
  }),
}));

vi.mock("@/hooks/useVideoRatings", () => ({
  useTopVideos: () => ({ videos: hookState.videos, loading: false }),
}));

vi.mock("@/hooks/useAnalytics", () => ({
  useAnalytics: () => ({ trackSummaryClick: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
  useParams: () => ({ locale: "en" }),
}));

vi.mock("@/navigation", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

vi.mock("@/components/ai/ZaneBotIcon", () => ({
  ZaneBotIcon: () => <span aria-hidden="true" />,
}));

vi.mock("@/components/EditSummaryModal", () => ({
  EditSummaryModal: () => null,
}));

// The three sections are stubs: the test is about what reaches them, not about
// how they paint it.
vi.mock("@/components/home/SummariesSection", () => ({
  SummariesSection: ({ displaySummaries }: { displaySummaries: Array<{ subject?: string }> }) => (
    <div data-testid="summaries">
      {displaySummaries.map((s) => s.subject).join(",")}
    </div>
  ),
}));
vi.mock("@/components/home/VideosSection", () => ({
  VideosSection: ({ displayVideos }: { displayVideos: Array<{ subject?: string }> }) => (
    <div data-testid="videos">{displayVideos.map((v) => v.subject).join(",")}</div>
  ),
}));
vi.mock("@/components/home/QuizzesSection", () => ({
  QuizzesSection: ({ displayQuizzes }: { displayQuizzes: Array<{ subject?: string }> }) => (
    <div data-testid="quizzes">{displayQuizzes.map((q) => q.subject).join(",")}</div>
  ),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => {
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      chain.select = self;
      chain.eq = self;
      chain.order = self;
      chain.limit = () => Promise.resolve({ data: hookState.quizzes, error: null });
      return chain;
    },
  },
}));

vi.mock("@/lib/queryCache", () => ({
  queryCache: { get: () => null, set: vi.fn() },
  cacheTTL: { quizzes: 1000 },
}));

vi.mock("next-intl", () => nextIntlMockFactory());

import HomeClient from "../HomeClient";

function summary(subject: string) {
  return {
    id: `summary-${subject}`,
    subject,
    status: "approved",
    avg_rating: 4,
    created_at: "2026-12-01T00:00:00Z",
  };
}

function video(subject: string) {
  return { id: `video-${subject}`, subject, avg_rating: 4 };
}

function quiz(subject: string) {
  return { id: `quiz-${subject}`, subject, status: "approved" };
}

beforeEach(() => {
  setMockIntlLocale("en");
  hookState.user = { id: "user-1" };
  hookState.isAdmin = false;
  hookState.effective = [];
  hookState.effectiveLoading = false;
  hookState.effectiveFailed = false;
  hookState.catalog = [
    { name: "Math", show_on_home: true },
    { name: "Biology", show_on_home: true },
  ];
  hookState.catalogLoading = false;
  hookState.summaries = [summary("Math"), summary("Biology")];
  hookState.videos = [video("Math"), video("Biology")];
  hookState.quizzes = [quiz("Math"), quiz("Biology")];
});

describe("HomeClient subject gate", () => {
  it("falls back to the catalog when the effective-subject read fails", async () => {
    // The RPC failure the deploy gap produces: no rows and isError.
    hookState.effective = [];
    hookState.effectiveFailed = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries").textContent).toContain("Math");
    expect(screen.getByTestId("videos").textContent).toContain("Math");
    // Both catalog subjects pass the gate, which is the pre-#529 behaviour.
    expect(screen.getByTestId("summaries").textContent).toContain("Biology");
  });

  it("still gates on the derived list when the read succeeds", async () => {
    hookState.effective = [{ name: "Math", show_on_home: true }];

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries").textContent).not.toContain("Biology");
    expect(screen.getByTestId("videos").textContent).not.toContain("Biology");
    expect(screen.getByTestId("quizzes").textContent).not.toContain("Biology");
  });

  it("falls back to the catalog for a guest, whose derived read is never issued", async () => {
    hookState.user = null;
    hookState.effective = [];
    hookState.effectiveFailed = false;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("summaries").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries").textContent).toContain("Biology");
  });

  it("honours show_on_home in the fallback list", async () => {
    hookState.effectiveFailed = true;
    hookState.catalog = [
      { name: "Math", show_on_home: true },
      { name: "Hidden Subject", show_on_home: false },
    ];
    hookState.summaries = [summary("Math"), summary("Hidden Subject")];

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("summaries").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries").textContent).not.toContain(
      "Hidden Subject",
    );
  });
});
