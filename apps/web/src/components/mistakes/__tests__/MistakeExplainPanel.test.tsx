// Issue #593 — the explanation panel must branch on the failure instead of
// collapsing every error into one "try again" state. Each test drives one
// response shape the panel can meet in production and asserts the copy the
// student sees plus whether a retry is offered.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { nextIntlMockFactory, setMockIntlLocale } from "@/test/mocks/next-intl";

const mocks = vi.hoisted(() => ({
  loggerWarn: vi.fn(),
  saveAiExplanation: vi.fn(),
  consumeTextStream: vi.fn(),
  fetchMock: vi.fn(),
}));

vi.mock("next-intl", () => nextIntlMockFactory());

vi.mock("@/lib/logger", () => ({
  logger: { warn: mocks.loggerWarn },
}));

vi.mock("@/components/MathDisplay", () => ({
  default: ({ latex }: { latex: string }) => <span>{latex}</span>,
}));

vi.mock("@/lib/supabase/mistakes", () => ({
  mistakeService: { saveAiExplanation: mocks.saveAiExplanation },
}));

vi.mock("@/lib/ai/stream-reader", () => ({
  consumeTextStream: mocks.consumeTextStream,
}));

import { MistakeExplainPanel } from "../MistakeExplainPanel";
import type { StudentMistake } from "@/lib/supabase/mistakes";

function makeMistake(overrides: Partial<StudentMistake> = {}): StudentMistake {
  return {
    id: "m-1",
    user_id: "u-1",
    source: "quiz",
    status: "needs_review",
    subject: "Math",
    quiz_title: "Algebra 1",
    question_text: "2 + 2 = ?",
    question_options: ["3", "4"],
    correct_answer: "4",
    wrong_answer: "3",
    explanation: null,
    note: null,
    quiz_id: null,
    quiz_attempt_id: null,
    question_id: null,
    created_at: "2026-12-31T00:00:00Z",
    updated_at: "2026-12-31T00:00:00Z",
    mastered_at: null,
    consecutive_correct: 0,
    ai_explanation: null,
    ai_explained_at: null,
    ...overrides,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderPanel() {
  return render(<MistakeExplainPanel mistake={makeMistake()} onClose={() => {}} />);
}

beforeEach(() => {
  setMockIntlLocale("en");
  localStorage.clear();
  mocks.loggerWarn.mockReset();
  mocks.saveAiExplanation.mockReset().mockResolvedValue(undefined);
  mocks.consumeTextStream.mockReset();
  mocks.fetchMock.mockReset();
  vi.stubGlobal("fetch", mocks.fetchMock);
});

describe("MistakeExplainPanel failure branching", () => {
  it("shows the feature as unavailable, with no retry, when the deployment has no AI key", async () => {
    mocks.fetchMock.mockResolvedValue(
      jsonResponse(503, {
        error: "ai_chat_disabled",
        message: "AI chat is not available on this deployment.",
      }),
    );

    renderPanel();

    expect(await screen.findByText("mistakes.explain.unavailable")).toBeInTheDocument();
    expect(screen.queryByText("mistakes.explain.retry")).not.toBeInTheDocument();
    expect(screen.queryByText("mistakes.explain.error")).not.toBeInTheDocument();
    expect(mocks.loggerWarn).toHaveBeenCalledWith("Mistake explanation request failed", {
      status: 503,
      code: "ai_chat_disabled",
    });
  });

  it("treats the service worker's 504 fallback as offline and keeps the retry", async () => {
    mocks.fetchMock.mockResolvedValue(
      new Response("masarx-sw: offline fallback", {
        status: 504,
        headers: { "x-masarx-sw": "offline-fallback" },
      }),
    );

    renderPanel();

    expect(await screen.findByText("mistakes.explain.offline")).toBeInTheDocument();
    expect(screen.getByText("mistakes.explain.retry")).toBeInTheDocument();
    expect(screen.queryByText("mistakes.explain.error")).not.toBeInTheDocument();
  });

  it("asks for sign-in on 401 and offers no retry", async () => {
    mocks.fetchMock.mockResolvedValue(jsonResponse(401, { error: "unauthorized" }));

    renderPanel();

    expect(await screen.findByText("mistakes.explain.auth")).toBeInTheDocument();
    const signIn = screen.getByText("mistakes.explain.signIn");
    expect(signIn.closest("a")).toHaveAttribute("href", "/en/login");
    expect(screen.queryByText("mistakes.explain.retry")).not.toBeInTheDocument();
  });

  it("keeps the generic retry for a 500 and recovers when the retry succeeds", async () => {
    mocks.fetchMock
      .mockResolvedValueOnce(jsonResponse(500, { error: "internal" }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    mocks.consumeTextStream.mockResolvedValue("ZANE says hi");

    renderPanel();

    expect(await screen.findByText("mistakes.explain.error")).toBeInTheDocument();
    const retry = screen.getByText("mistakes.explain.retry");
    await userEvent.click(retry);

    expect(await screen.findByText("ZANE says hi")).toBeInTheDocument();
    expect(mocks.fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("mistakes.explain.error")).not.toBeInTheDocument();
  });

  it("does not offer a retry for a 400, where retrying cannot succeed", async () => {
    mocks.fetchMock.mockResolvedValue(jsonResponse(400, { error: "invalid_body" }));

    renderPanel();

    expect(await screen.findByText("mistakes.explain.error")).toBeInTheDocument();
    expect(screen.queryByText("mistakes.explain.retry")).not.toBeInTheDocument();
  });

  it("treats a thrown fetch as retryable without claiming the user is offline", async () => {
    mocks.fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));

    renderPanel();

    expect(await screen.findByText("mistakes.explain.error")).toBeInTheDocument();
    expect(screen.getByText("mistakes.explain.retry")).toBeInTheDocument();
    expect(screen.queryByText("mistakes.explain.offline")).not.toBeInTheDocument();
    await waitFor(() =>
      expect(mocks.loggerWarn).toHaveBeenCalledWith(
        "Mistake explanation request failed",
        expect.objectContaining({ status: null, code: "TypeError" }),
      ),
    );
  });
});
