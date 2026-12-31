import { motion } from "framer-motion";
import { Plus, Trophy } from "lucide-react";

export interface SubjectExamItem {
  id: string;
  title: string;
  created_at: string | null;
  questionCount: number;
}

interface DashboardExamsSectionProps {
  isAdmin: boolean;
  exams: SubjectExamItem[];
  /** #574: the exams read is pending / failed — the empty state waits for it. */
  loading?: boolean;
  isError?: boolean;
  tSubjectPage: (key: string) => string;
  onAddExam: () => void;
  onPlayExam: (examId: string) => void;
}

/**
 * Spec 068 (#437): subject-level exams on the subject dashboard — the exam
 * list the global /quizzes page shows, scoped to this subject and including
 * exams not tied to a single lecture (midterms/finals). Cards deep-link into
 * the same /quiz-play/[quizId] flow as the global page.
 */
export function DashboardExamsSection({
  isAdmin,
  exams,
  loading = false,
  isError = false,
  tSubjectPage,
  onAddExam,
  onPlayExam,
}: DashboardExamsSectionProps) {
  return (
    <motion.div
      variants={{ hidden: { opacity: 0 }, show: { opacity: 1 } }}
      className="space-y-6"
    >
      <div className="flex items-center gap-3 mb-2">
        <Trophy className="w-6 h-6 text-brand-blue" />
        <h2 className="text-2xl font-black text-slate-900 dark:text-white">
          {tSubjectPage("exams")}
        </h2>
        {isAdmin && (
          <button
            onClick={onAddExam}
            className="ms-auto flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-blue text-white font-black text-xs sm:text-sm hover:shadow-lg hover:shadow-brand-blue/30 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            {tSubjectPage("addExam")}
          </button>
        )}
      </div>

      {loading ? (
        <div
          role="status"
          className="p-8 text-center rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-slate-400 font-bold"
        >
          {tSubjectPage("loadingExams")}
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="p-8 text-center rounded-3xl bg-rose-50 dark:bg-rose-900/10 border border-rose-200 dark:border-rose-900/40 text-rose-600 dark:text-rose-300 font-bold"
        >
          {tSubjectPage("examsLoadError")}
        </div>
      ) : exams.length === 0 ? (
        <div className="p-8 text-center rounded-3xl bg-slate-50 dark:bg-slate-900 border border-slate-100 dark:border-slate-800 text-slate-400 font-bold italic">
          {tSubjectPage("noSubjectExams")}
        </div>
      ) : (
        <motion.div
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          initial="hidden"
          animate="show"
          variants={{
            hidden: { opacity: 0 },
            show: {
              opacity: 1,
              transition: { staggerChildren: 0.05 },
            },
          }}
        >
          {exams.map((exam) => (
            <motion.div
              key={exam.id}
              variants={{
                hidden: { opacity: 0, y: 16 },
                show: { opacity: 1, y: 0 },
              }}
              className="group flex flex-col gap-4 rounded-[2rem] bg-white dark:bg-slate-900 border-2 border-slate-100 dark:border-slate-800 hover:border-brand-blue transition-all duration-300 p-6"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-brand-blue/10 text-brand-blue shrink-0">
                  <Trophy className="w-5 h-5" />
                </div>
                <h3 className="font-black text-slate-900 dark:text-white leading-tight">
                  {exam.title}
                </h3>
              </div>
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {exam.questionCount} {tSubjectPage("questions")}
              </div>
              <button
                onClick={() => onPlayExam(exam.id)}
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-brand-blue text-white font-black text-sm group-hover:shadow-lg group-hover:shadow-brand-blue/30 transition-all active:scale-95"
              >
                {tSubjectPage("startChallenge")}
              </button>
            </motion.div>
          ))}
        </motion.div>
      )}
    </motion.div>
  );
}