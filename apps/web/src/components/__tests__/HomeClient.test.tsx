import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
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
    locale: "en",
    effective: [] as Array<{ name: string; show_on_home: boolean }>,
    effectiveLoading: false,
    effectiveFailed: false,
    catalog: [] as Array<{ name: string; show_on_home: boolean | null }>,
    catalogLoading: false,
    catalogError: false,
    summaries: [] as Array<Record<string, unknown>>,
    summariesError: false,
    videos: [] as Array<Record<string, unknown>>,
    videosError: false,
    quizzes: [] as Array<Record<string, unknown>>,
    quizzesError: false,
    push: vi.fn(),
    editSummary: vi.fn(),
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
    isError: hookState.catalogError,
  }),
}));

vi.mock("@/hooks/useSummaries", () => ({
  useSummaries: () => ({
    summaries: hookState.summaries,
    editSummary: hookState.editSummary,
    loading: false,
    isError: hookState.summariesError,
  }),
}));

vi.mock("@/hooks/useVideoRatings", () => ({
  useTopVideos: () => ({
    videos: hookState.videos,
    loading: false,
    isError: hookState.videosError,
  }),
}));

vi.mock("@/hooks/useAnalytics", () => ({
  useAnalytics: () => ({ trackSummaryClick: vi.fn() }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: hookState.push }),
  useParams: () => ({ locale: hookState.locale }),
}));

vi.mock("@/navigation", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));

vi.mock("@/components/ai/ZaneBotIcon", () => ({
  ZaneBotIcon: () => <span aria-hidden="true" />,
}));

vi.mock("@/components/EditSummaryModal", () => ({
  EditSummaryModal: ({
    isOpen,
    onClose,
    onSave,
  }: {
    isOpen: boolean;
    onClose: () => void;
    onSave: (id: string, updates: Record<string, unknown>) => void;
  }) =>
    isOpen ? (
      <div data-testid="edit-modal">
        <button type="button" data-testid="edit-close" onClick={onClose} />
        <button
          type="button"
          data-testid="edit-save"
          onClick={() => onSave("summary-1", { title: "updated" })}
        />
      </div>
    ) : null,
}));

// The three sections are stubs: the test is about what reaches them, not about
// how they paint it.
vi.mock("@/components/home/SummariesSection", () => ({
  SummariesSection: ({
    displaySummaries,
    isError,
    onNavigate,
    onEditSummary,
  }: {
    displaySummaries: Array<{ subject?: string; id?: string }>;
    isError?: boolean;
    onNavigate: (page: string, id?: string) => void;
    onEditSummary: (summary: Record<string, unknown>) => void;
  }) => (
    <div data-testid="summaries" data-error={String(Boolean(isError))}>
      {displaySummaries.map((s) => s.subject).join(",")}
      <button type="button" data-testid="nav-plain" onClick={() => onNavigate("subjects")} />
      <button
        type="button"
        data-testid="nav-detail"
        onClick={() => onNavigate("subjects", "s-1")}
      />
      <button
        type="button"
        data-testid="edit-summary"
        onClick={() => onEditSummary({ id: "summary-1" })}
      />
    </div>
  ),
}));
vi.mock("@/components/home/VideosSection", () => ({
  VideosSection: ({
    displayVideos,
    isError,
  }: {
    displayVideos: Array<{ subject?: string }>;
    isError?: boolean;
  }) => (
    <div data-testid="videos" data-error={String(Boolean(isError))}>
      {displayVideos.map((v) => v.subject).join(",")}
    </div>
  ),
}));
vi.mock("@/components/home/QuizzesSection", () => ({
  QuizzesSection: ({
    displayQuizzes,
    isError,
  }: {
    displayQuizzes: Array<{ subject?: string }>;
    isError?: boolean;
  }) => (
    <div data-testid="quizzes" data-error={String(Boolean(isError))}>
      {displayQuizzes.map((q) => q.subject).join(",")}
    </div>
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
      chain.limit = () =>
        Promise.resolve(
          hookState.quizzesError
            ? { data: null, error: { message: "boom" } }
            : { data: hookState.quizzes, error: null },
        );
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
  hookState.locale = "en";
  hookState.effective = [
    { name: "Math", show_on_home: true },
    { name: "Biology", show_on_home: true },
  ];
  hookState.effectiveLoading = false;
  hookState.effectiveFailed = false;
  hookState.catalog = [
    { name: "Math", show_on_home: true },
    { name: "Biology", show_on_home: true },
  ];
  hookState.catalogLoading = false;
  hookState.catalogError = false;
  hookState.summaries = [summary("Math"), summary("Biology")];
  hookState.summariesError = false;
  hookState.videos = [video("Math"), video("Biology")];
  hookState.videosError = false;
  hookState.quizzes = [quiz("Math"), quiz("Biology")];
  hookState.quizzesError = false;
  hookState.push = vi.fn();
  hookState.editSummary = vi.fn();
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

describe("HomeClient error states (#574)", () => {
  it("passes a summaries failure to the summaries section only", async () => {
    hookState.summariesError = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries")).toHaveAttribute("data-error", "true");
    expect(screen.getByTestId("videos")).toHaveAttribute("data-error", "false");
    expect(screen.getByTestId("quizzes")).toHaveAttribute("data-error", "false");
  });

  it("passes a videos failure to the videos section only", async () => {
    hookState.videosError = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries")).toHaveAttribute("data-error", "false");
    expect(screen.getByTestId("videos")).toHaveAttribute("data-error", "true");
    expect(screen.getByTestId("quizzes")).toHaveAttribute("data-error", "false");
  });

  it("passes a failed catalog gate to all three sections when the derived list is not in hand", async () => {
    hookState.effectiveFailed = true;
    hookState.catalogError = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes")).toHaveAttribute("data-error", "true");
    });
    expect(screen.getByTestId("summaries")).toHaveAttribute("data-error", "true");
    expect(screen.getByTestId("videos")).toHaveAttribute("data-error", "true");
  });

  it("ignores a catalog failure while the derived list is in hand", async () => {
    hookState.effective = [{ name: "Math", show_on_home: true }];
    hookState.catalogError = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByTestId("summaries")).toHaveAttribute("data-error", "false");
    expect(screen.getByTestId("videos")).toHaveAttribute("data-error", "false");
    expect(screen.getByTestId("quizzes")).toHaveAttribute("data-error", "false");
  });

  it("passes a quizzes read failure to the quizzes section", async () => {
    hookState.quizzesError = true;

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes")).toHaveAttribute("data-error", "true");
    });
    expect(screen.getByTestId("summaries")).toHaveAttribute("data-error", "false");
    expect(screen.getByTestId("videos")).toHaveAttribute("data-error", "false");
  });

  it("navigates with and without an id and opens, saves and closes the edit modal", async () => {
    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });

    fireEvent.click(screen.getByTestId("nav-plain"));
    expect(hookState.push).toHaveBeenCalledWith("/en/subjects");
    fireEvent.click(screen.getByTestId("nav-detail"));
    expect(hookState.push).toHaveBeenCalledWith("/en/subjects/s-1");

    fireEvent.click(screen.getByTestId("edit-summary"));
    expect(screen.getByTestId("edit-modal")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("edit-save"));
    await waitFor(() => {
      expect(hookState.editSummary).toHaveBeenCalledWith("summary-1", {
        title: "updated",
      });
    });
    await waitFor(() => {
      expect(screen.queryByTestId("edit-modal")).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("edit-summary"));
    fireEvent.click(screen.getByTestId("edit-close"));
    expect(screen.queryByTestId("edit-modal")).not.toBeInTheDocument();
  });

  it("renders the Arabic heading variant when the locale is ar", async () => {
    hookState.locale = "ar";

    render(<HomeClient />);

    await waitFor(() => {
      expect(screen.getByTestId("quizzes").textContent).toContain("Math");
    });
    expect(screen.getByText("home.askZane")).toBeInTheDocument();
  });
});
