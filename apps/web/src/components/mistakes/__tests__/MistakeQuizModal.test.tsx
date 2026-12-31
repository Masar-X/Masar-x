import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mocks = vi.hoisted(() => ({
  recordReviewResult: vi.fn(),
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
  loggerWarn: vi.fn(),
}));

vi.mock("next-intl", () => ({
  useTranslations: (ns?: string) => (key: string, values?: Record<string, string | number>) => {
    const label = ns ? `${ns}.${key}` : key;
    return values && Object.keys(values).length > 0
      ? `${label} ${JSON.stringify(values)}`
      : label;
  },
}));

vi.mock("sonner", () => ({
  toast: {
    error: mocks.toastError,
    success: mocks.toastSuccess,
  },
}));

vi.mock("@/lib/logger", () => ({
  logger: {
    warn: mocks.loggerWarn,
  },
}));

vi.mock("@/components/MathDisplay", () => ({
  default: ({ latex }: { latex: string }) => <span>{latex}</span>,
}));

vi.mock("@/components/mistakes/MistakeExplainPanel", () => ({
  MistakeExplainPanel: () => null,
}));

vi.mock("@/lib/supabase/mistakes", () => ({
  mistakeService: {
    recordReviewResult: mocks.recordReviewResult,
  },
}));

import { MistakeQuizModal } from "../MistakeQuizModal";
import type { StudentMistake } from "@/lib/supabase/mistakes";

function makeMistake(overrides: Partial<StudentMistake> = {}): StudentMistake {
  return {
    id: "m-1",
    user_id: "u-1",
    source: "quiz",
    status: "needs_review",
    subject: "Math",
    quiz_title: "Algebra 1",
    question_text: "What is 2 + 2?",
    question_options: ["3", "4", "5"],
    correct_answer: "4",
    wrong_answer: "3",
    explanation: "Basic addition",
    note: null,
    quiz_id: "q-1",
    quiz_attempt_id: "att-1",
    question_id: "qq-1",
    created_at: "2026-12-30T10:00:00Z",
    updated_at: "2026-12-30T10:00:00Z",
    mastered_at: null,
    deleted_at: null,
    consecutive_correct: 0,
    ai_explanation: null,
    ai_explained_at: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("MistakeQuizModal — failed write consistency & surfacing (#579)", () => {
  it("MCQ correct answer: keeps session counters consistent with unchanged streak and surfaces failure to student", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const rowState = { consecutive_correct: 0, status: "needs_review" as const };
    const mistake = makeMistake();

    // First write fails — DB streak does not move
    mocks.recordReviewResult.mockRejectedValueOnce(new Error("DB write failed"));

    render(
      <MistakeQuizModal
        isOpen
        onClose={vi.fn()}
        pool={[mistake]}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.start" }));
    expect(screen.getByText('mistakes.quiz.streakCorrect {"count":0}')).toBeInTheDocument();

    // Select the correct option ("4"); write fails
    await user.click(screen.getByRole("button", { name: "4" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("mistakes.quiz.saveError");
    });

    // Failure is surfaced (both inline alert and toast) as well as logged
    expect(mocks.toastError).toHaveBeenCalledWith("mistakes.quiz.saveError");
    expect(mocks.loggerWarn).toHaveBeenCalledTimes(1);

    // Session score did NOT get ahead of the row's streak
    expect(rowState.consecutive_correct).toBe(0);
    expect(screen.getByText('mistakes.quiz.streakCorrect {"count":0}')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();

    // Question remains unanswered so the student can retry cleanly
    expect(screen.queryByRole("button", { name: "mistakes.quiz.finish" })).toBeNull();
    expect(screen.getByRole("button", { name: "4" })).toBeEnabled();

    // Retry succeeds — both streak and session counter advance together
    mocks.recordReviewResult.mockImplementationOnce(async () => {
      rowState.consecutive_correct += 1;
      return { mastered: false };
    });

    await user.click(screen.getByRole("button", { name: "4" }));

    await waitFor(() => {
      expect(screen.getByText('mistakes.quiz.streakCorrect {"count":1}')).toBeInTheDocument();
    });
    expect(rowState.consecutive_correct).toBe(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(onChanged).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.finish" }));
    expect(screen.getByText("mistakes.quiz.resultsTitle")).toBeInTheDocument();
    // 1 correct, 0 wrong, 0 mastered
    const correctCard = screen.getByText("mistakes.quiz.resultsCorrect").parentElement!;
    const wrongCard = screen.getByText("mistakes.quiz.resultsWrong").parentElement!;
    expect(correctCard).toHaveTextContent("1");
    expect(wrongCard).toHaveTextContent("0");
  });

  it("MCQ wrong answer: does not increment wrongCount when the write fails", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const mistake = makeMistake();

    mocks.recordReviewResult
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce({ mastered: false });

    render(
      <MistakeQuizModal
        isOpen
        onClose={vi.fn()}
        pool={[mistake]}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.start" }));

    // Click wrong option ("3") -> write fails
    await user.click(screen.getByRole("button", { name: "3" }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("mistakes.quiz.saveError");
    });
    expect(mocks.toastError).toHaveBeenCalledWith("mistakes.quiz.saveError");
    expect(onChanged).not.toHaveBeenCalled();

    // Retry with the correct option ("4") -> write succeeds
    await user.click(screen.getByRole("button", { name: "4" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "mistakes.quiz.finish" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.finish" }));
    // If the failed wrong click had leaked into wrongCount, resultsWrong would be 1
    const correctCard = screen.getByText("mistakes.quiz.resultsCorrect").parentElement!;
    const wrongCard = screen.getByText("mistakes.quiz.resultsWrong").parentElement!;
    expect(correctCard).toHaveTextContent("1");
    expect(wrongCard).toHaveTextContent("0");
  });

  it("Self-check path: keeps counters consistent with row streak on failure and surfaces error", async () => {
    const user = userEvent.setup();
    const onChanged = vi.fn();
    const rowState = { consecutive_correct: 1 };
    const selfCheckMistake = makeMistake({
      id: "m-manual",
      source: "manual",
      question_options: null,
      consecutive_correct: 1,
    });

    mocks.recordReviewResult
      .mockRejectedValueOnce(new Error("network offline"))
      .mockImplementationOnce(async () => {
        rowState.consecutive_correct += 1;
        return { mastered: true };
      });

    render(
      <MistakeQuizModal
        isOpen
        onClose={vi.fn()}
        pool={[selfCheckMistake]}
        onChanged={onChanged}
      />,
    );

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.start" }));
    await user.click(screen.getByRole("button", { name: "mistakes.quiz.revealAnswer" }));

    // First click fails — counter must stay 0, row streak stays 1, error surfaced
    await user.click(screen.getByRole("button", { name: "mistakes.quiz.gotItRight" }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent("mistakes.quiz.saveError");
    });
    expect(mocks.toastError).toHaveBeenCalledWith("mistakes.quiz.saveError");
    expect(screen.getByText('mistakes.quiz.streakCorrect {"count":0}')).toBeInTheDocument();
    expect(rowState.consecutive_correct).toBe(1);
    expect(onChanged).not.toHaveBeenCalled();

    // Retry succeeds -> streak advances to 2, mistake graduates to mastered
    await user.click(screen.getByRole("button", { name: "mistakes.quiz.gotItRight" }));

    await waitFor(() => {
      expect(screen.getByText('mistakes.quiz.streakCorrect {"count":1}')).toBeInTheDocument();
    });
    expect(rowState.consecutive_correct).toBe(2);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.toastSuccess).toHaveBeenCalledTimes(1);
    expect(onChanged).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "mistakes.quiz.finish" }));
    const correctCard = screen.getByText("mistakes.quiz.resultsCorrect").parentElement!;
    const wrongCard = screen.getByText("mistakes.quiz.resultsWrong").parentElement!;
    const masteredCard = screen.getByText("mistakes.quiz.resultsMastered").parentElement!;
    expect(correctCard).toHaveTextContent("1");
    expect(wrongCard).toHaveTextContent("0");
    expect(masteredCard).toHaveTextContent("1");
  });
});
