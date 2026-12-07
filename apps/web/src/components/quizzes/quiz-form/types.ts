export type AcademicLevelOption = { id: string; name: string };
export type DepartmentOption = { id: string; name: string };
export type SubjectOption = { id: string; name: string };
export type SummaryOption = { id: string; title: string };
export type LectureOption = { id: string; label: string };

export type QuizQuestion = {
  type: "multiple-choice" | "true-false";
  question: string;
  imageUrl: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
};

export type QuizFormData = {
  title: string;
  durationMinutes: string;
  year: string;
  semester: string;
  department: string;
  subject: string;
  /** Spec 068 (#437): subject uuid anchor + optional lecture FK (see saveQuiz). */
  subjectId: string;
  lectureId: string;
  summaryId: string;
  description: string;
  questions: QuizQuestion[];
};
