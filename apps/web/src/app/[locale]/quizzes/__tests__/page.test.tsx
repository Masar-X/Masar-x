// #574 — the quizzes page empty state must wait for every read behind the
// list (the quizzes read and the subjects read) and must yield to an error
// message when either failed.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

const { state } = vi.hoisted(() => ({
  state: {
    auth: { user: { id: "u-1" } as { id: string } | null, isAdmin: false },
    subjects: {
      subjects: [] as Array<{ id: string; name: string }>,
      loading: false,
      isError: false,
    },
    quizzes: {
      quizzes: [] as unknown[],
      loading: false,
      isError: false,
    },
    filteredQuizzes: [] as unknown[],
  },
}));

vi.mock("next-intl", () => nextIntlMockFactory());

vi.mock("next/dynamic", async () => {
  const React = await import("react");
  return {
    default: (loader: () => Promise<unknown>) => {
      const Lazy = React.lazy(async () => {
        const loaded = await loader();
        const component = (
          typeof loaded === "function"
            ? loaded
            : (loaded as { default: React.ComponentType }).default
        ) as React.ComponentType;
        return { default: component };
      });
      return function DynamicMock(props: Record<string, unknown>) {
        return React.createElement(
          React.Suspense,
          { fallback: React.createElement("div", { "data-testid": "dynamic-fallback" }) },
          React.createElement(Lazy, props),
        );
      };
    },
  };
});

vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock("@/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => state.auth,
}));

vi.mock("@/hooks/useSubjects", () => ({
  useSubjects: () => state.subjects,
}));

vi.mock("@/hooks/useAcademicOptions", () => ({
  useAcademicOptions: () => ({
    levels: [],
    getDepartmentsForLevelName: () => [],
  }),
}));

vi.mock("../_hooks/useQuizzesData", () => ({
  useQuizzesData: () => ({
    quizzes: state.quizzes.quizzes,
    loading: state.quizzes.loading,
    isError: state.quizzes.isError,
    loadQuizzes: vi.fn(),
    summaries: [],
    lectures: [],
    saveQuiz: vi.fn(),
    loadQuizForEdit: vi.fn(),
    deleteQuiz: vi.fn(),
  }),
}));

vi.mock("../_hooks/useQuizzesFilters", () => ({
  useQuizzesFilters: () => ({
    filters: {
      search: "",
      subject: "",
      department: "",
      year: "",
      semester: "",
    },
    setFilters: vi.fn(),
    quizzesWithMeta: [],
    filterOptions: {
      subjects: [],
      departments: [],
      years: [],
      semesters: [],
    },
    filteredQuizzes: state.filteredQuizzes,
  }),
}));

vi.mock("../_hooks/useQuizzesModals", () => ({
  useQuizzesModals: () => ({
    deleteDialogOpen: false,
    quizToDelete: null,
    isDeletingQuiz: false,
    setIsDeletingQuiz: vi.fn(),
    showCreateForm: false,
    setShowCreateForm: vi.fn(),
    showImportModal: false,
    setShowImportModal: vi.fn(),
    importJson: "",
    setImportJson: vi.fn(),
    importMode: "json",
    setImportMode: vi.fn(),
    isGenerating: false,
    setIsGenerating: vi.fn(),
    editingQuiz: null,
    setEditingQuiz: vi.fn(),
    openDeleteDialog: vi.fn(),
    closeDeleteDialog: vi.fn(),
    resetImportState: vi.fn(),
  }),
}));

vi.mock("../_hooks/useQuizFormState", () => ({
  useQuizFormState: () => ({
    formData: {
      title: "",
      description: "",
      durationMinutes: "",
      department: "",
      year: "",
      semester: "",
      subject: "",
      subjectId: "",
      lectureId: "",
      summaryId: "",
      questions: [],
    },
    setFormData: vi.fn(),
    resetForm: vi.fn(),
    addQuestion: vi.fn(),
    deleteQuestion: vi.fn(),
    updateQuestion: vi.fn(),
    updateOption: vi.fn(),
    handleImageUpload: vi.fn(),
    selectedFormSemesterNumber: null,
  }),
}));

vi.mock("../_hooks/useQuizImport", () => ({
  useQuizImport: () => ({ handleImport: vi.fn() }),
}));

vi.mock("@/components/quizzes/QuizDashboardHeader", () => ({
  QuizDashboardHeader: () => null,
}));
vi.mock("@/components/quizzes/QuizDashboardFilters", () => ({
  QuizDashboardFilters: () => null,
}));
vi.mock("../_components/PreviousExamsButton", () => ({
  PreviousExamsButton: () => null,
}));
vi.mock("../_components/QuizzesList", () => ({
  QuizzesList: () => null,
}));
vi.mock("../_components/QuizzesLoading", () => ({
  QuizzesLoading: () => <div data-testid="quizzes-loading" />,
}));

import QuizDashboardPage from "../page";

beforeEach(() => {
  state.auth = { user: { id: "u-1" }, isAdmin: false };
  state.subjects = { subjects: [], loading: false, isError: false };
  state.quizzes = { quizzes: [], loading: false, isError: false };
  state.filteredQuizzes = [];
});

describe("QuizzesPage empty-state guards (#574)", () => {
  it("shows the loading state, not the empty state, while the quizzes read is pending", async () => {
    state.quizzes = { quizzes: [], loading: true, isError: false };

    render(<QuizDashboardPage />);

    expect(await screen.findByTestId("quizzes-loading")).toBeInTheDocument();
    expect(screen.queryByText("quizzes.noExamsFound")).not.toBeInTheDocument();
  });

  it("shows the loading state, not the empty state, while the subjects read is pending", async () => {
    state.subjects = { subjects: [], loading: true, isError: false };

    render(<QuizDashboardPage />);

    expect(await screen.findByTestId("quizzes-loading")).toBeInTheDocument();
    expect(screen.queryByText("quizzes.noExamsFound")).not.toBeInTheDocument();
  });

  it("shows its own error message instead of the empty state when the quizzes read failed", async () => {
    state.quizzes = { quizzes: [], loading: false, isError: true };

    render(<QuizDashboardPage />);

    expect(await screen.findByText("quizzes.loadError")).toBeInTheDocument();
    expect(screen.queryByText("quizzes.noExamsFound")).not.toBeInTheDocument();
  });

  it("shows its own error message instead of the empty state when the subjects read failed", async () => {
    state.subjects = { subjects: [], loading: false, isError: true };

    render(<QuizDashboardPage />);

    expect(await screen.findByText("quizzes.loadError")).toBeInTheDocument();
    expect(screen.queryByText("quizzes.noExamsFound")).not.toBeInTheDocument();
  });

  it("shows the empty state only after both reads settled empty", async () => {
    render(<QuizDashboardPage />);

    expect(await screen.findByText("quizzes.noExamsFound")).toBeInTheDocument();
    expect(screen.queryByText("quizzes.loadError")).not.toBeInTheDocument();
  });
});
