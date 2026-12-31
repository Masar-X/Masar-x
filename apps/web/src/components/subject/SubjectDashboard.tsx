import { motion } from "framer-motion";
import { DashboardHero } from "./dashboard/DashboardHero";
import { DashboardStats } from "./dashboard/DashboardStats";
import { DashboardLectureList } from "./dashboard/DashboardLectureList";
import { DashboardExamsSection } from "./dashboard/DashboardExamsSection";
import type { SubjectExamItem } from "./dashboard/DashboardExamsSection";

type LectureIndexItem = {
  key: string;
  label: string;
  order: number;
  counts: {
    summaries: number;
    videos: number;
    files: number;
    exams: number;
  };
};

type DashboardData = {
  professor: string;
  professorAr?: string | null;
  professorGender?: "male" | "female";
  description: string;
  descriptionAr?: string | null;
  progress: number;
  schedule: string;
  nextLecture: string;
  totalLectures: string;
};

export function SubjectDashboard(props: {
  isRTL: boolean;
  isAdmin: boolean;
  normalizedSubjectName: string;
  dashboardData: DashboardData;
  lectureIndex: LectureIndexItem[];
  /** Spec 068 (#437): subject-level exams, incl. lecture-less midterms/finals. */
  exams: SubjectExamItem[];
  /** #574: the exams read is pending / failed. */
  examsLoading?: boolean;
  examsError?: boolean;
  tSubjectPage: (key: string) => string;
  onBackToSubjects: () => void;
  onEditSubject: () => void;
  onAddLecture: () => void;
  onAddExam: () => void;
  onPlayExam: (examId: string) => void;
  onSelectLecture: (lectureKey: string) => void;
}) {
  const {
    isRTL,
    isAdmin,
    normalizedSubjectName,
    dashboardData,
    lectureIndex,
    exams,
    examsLoading,
    examsError,
    tSubjectPage,
    onBackToSubjects,
    onEditSubject,
    onAddLecture,
    onAddExam,
    onPlayExam,
    onSelectLecture,
  } = props;

  return (
    <motion.div
      initial="hidden"
      animate="show"
      variants={{
        hidden: { opacity: 0 },
        show: {
          opacity: 1,
          transition: {
            staggerChildren: 0.05,
            delayChildren: 0.2,
          },
        },
      }}
      className={`space-y-12 pb-12 text-start`}
      dir={isRTL ? "rtl" : "ltr"}
    >
      <DashboardHero
        isRTL={isRTL}
        isAdmin={isAdmin}
        normalizedSubjectName={normalizedSubjectName}
        dashboardData={dashboardData}
        tSubjectPage={tSubjectPage}
        onBackToSubjects={onBackToSubjects}
        onEditSubject={onEditSubject}
      />

      <DashboardStats
        lectureCount={lectureIndex.length}
        totalLectures={dashboardData.totalLectures}
        tSubjectPage={tSubjectPage}
      />

      <DashboardLectureList
        isRTL={isRTL}
        isAdmin={isAdmin}
        lectureIndex={lectureIndex}
        tSubjectPage={tSubjectPage}
        onAddLecture={onAddLecture}
        onSelectLecture={onSelectLecture}
      />

      <DashboardExamsSection
        isAdmin={isAdmin}
        exams={exams}
        loading={examsLoading}
        isError={examsError}
        tSubjectPage={tSubjectPage}
        onAddExam={onAddExam}
        onPlayExam={onPlayExam}
      />
    </motion.div>
  );
}
