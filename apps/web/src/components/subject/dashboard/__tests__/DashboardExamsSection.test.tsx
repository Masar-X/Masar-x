// Spec 068 (#437) — DashboardExamsSection unit tests.
// framer-motion is mocked to plain DOM elements; strings arrive as props
// (the label-driven pattern), so no i18n provider is needed.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
  return { motion: new Proxy({}, { get: (_t, tag: string) => make(tag) }) };
});

import { DashboardExamsSection } from "../DashboardExamsSection";
import type { SubjectExamItem } from "../DashboardExamsSection";

const t = (key: string): string => {
  const table: Record<string, string> = {
    exams: "Exams",
    noSubjectExams: "No exams available for this subject yet.",
    loadingExams: "Loading exams...",
    examsLoadError: "Could not load the exams. Try again in a moment.",
    questions: "Questions",
    startChallenge: "Start Challenge",
    addExam: "Add Exam",
    "exam.questions": "Questions",
  };
  return table[key] ?? key;
};

const EXAMS: SubjectExamItem[] = [
  { id: "exam-1", title: "Midterm 2021", created_at: null, questionCount: 12 },
  { id: "exam-2", title: "Final 2023", created_at: null, questionCount: 8 },
];

const base = (over: Record<string, unknown> = {}) => ({
  isAdmin: false,
  exams: EXAMS,
  loading: false,
  isError: false,
  tSubjectPage: t,
  onAddExam: vi.fn(),
  onPlayExam: vi.fn(),
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
});

describe("DashboardExamsSection", () => {
  it("renders every exam with its title and question count", () => {
    render(<DashboardExamsSection {...base()} />);

    expect(screen.getByRole("heading", { name: "Exams" })).toBeVisible();
    expect(screen.getByText("Midterm 2021")).toBeVisible();
    expect(screen.getByText("Final 2023")).toBeVisible();
    expect(screen.getByText("12 Questions")).toBeVisible();
    expect(screen.getByText("8 Questions")).toBeVisible();
  });

  it("starts the clicked exam through the shared /quiz-play flow", () => {
    const onPlayExam = vi.fn();
    render(<DashboardExamsSection {...base({ onPlayExam })} />);

    // Two cards → two start buttons; the first card's button plays exam-1.
    const startButtons = screen.getAllByRole("button", { name: "Start Challenge" });
    expect(startButtons).toHaveLength(2);
    fireEvent.click(startButtons[0]);
    expect(onPlayExam).toHaveBeenCalledTimes(1);
    expect(onPlayExam).toHaveBeenCalledWith("exam-1");
  });

  it("shows the empty state only when the subject has no exams", () => {
    render(<DashboardExamsSection {...base({ exams: [] })} />);

    expect(screen.getByText("No exams available for this subject yet.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Start Challenge" })).toBeNull();
  });

  it("shows a loading state instead of the empty state while the exams read is pending", () => {
    render(<DashboardExamsSection {...base({ exams: [], loading: true })} />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading exams...");
    expect(screen.queryByText("No exams available for this subject yet.")).toBeNull();
  });

  it("shows the error message instead of the empty state when the exams read failed", () => {
    render(<DashboardExamsSection {...base({ exams: [], isError: true })} />);

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Could not load the exams. Try again in a moment.",
    );
    expect(screen.queryByText("No exams available for this subject yet.")).toBeNull();
  });

  it("offers the add-exam shortcut to admins only", () => {
    const onAddExam = vi.fn();
    const { rerender } = render(
      <DashboardExamsSection {...base({ isAdmin: true, onAddExam })} />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Add Exam" }));
    expect(onAddExam).toHaveBeenCalledTimes(1);

    rerender(<DashboardExamsSection {...base({ isAdmin: false, onAddExam })} />);
    expect(screen.queryByRole("button", { name: "Add Exam" })).toBeNull();
  });
});