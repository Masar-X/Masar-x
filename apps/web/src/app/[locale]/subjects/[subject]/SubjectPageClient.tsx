"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { SubjectDashboard } from "@/components/subject/SubjectDashboard";
import { LectureDetailView } from "@/components/subject/LectureDetailView";
import { AddLectureModal } from "@/components/subject/AddLectureModal";
import { inferLectureKeyFromTitle } from "@/utils/lecture-inference";
import { useSubjectModals } from "@/hooks/useSubjectModals";
import { useLectureContent } from "@/hooks/useLectureContent";
import type { SubjectExamItem } from "@/components/subject/dashboard/DashboardExamsSection";
import { useManageLectures } from "@/hooks/useManageLectures";
import { useAnalytics } from "@/hooks/useAnalytics";
import { trackFileDownload } from "@/lib/metrics-client";
import { useIsDesktopRuntime } from "@/lib/desktop/useIsDesktopRuntime";
import { StudyWorkspace } from "@/components/desktop/workspace/StudyWorkspace";
import type { WorkspaceLecture } from "@/components/desktop/workspace/types";
import { toast } from "sonner";
import { logger } from "@/lib/logger";
import type {
  ContentItem,
  LectureIndexItem,
} from "@/components/subject/lecture-detail/types";

interface SubjectLecture {
  id: string;
  lecture_key: string;
  lecture_label: string;
  order_index: number;
}

type SubjectRow = {
  id: string;
  name: string;
  name_en?: string | null;
  professor?: string | null;
  professor_ar?: string | null;
  professor_gender?: string | null;
  description?: string | null;
  description_ar?: string | null;
  schedule?: string | null;
  location?: string | null;
};

/** Single place that maps a subject row onto the dashboard view model. */
function dashboardFromRow(row: SubjectRow) {
  return {
    name: row.name,
    nameEn: (row.name_en || null) as string | null,
    professor: row.professor || "",
    professorAr: (row.professor_ar || null) as string | null,
    professorGender:
      (row.professor_gender as "male" | "female") || ("male" as const),
    description: row.description || "",
    descriptionAr: (row.description_ar || null) as string | null,
    progress: 0, // This would normally be calculated from user progress
    schedule: row.schedule || "",
    nextLecture: row.location || "",
    totalLectures: "0/0",
  };
}

interface SubjectPageClientProps {
  /** Server-fetched payload (issue #428): skips the client waterfall. */
  initialSubject?: SubjectRow | null;
  initialLectures?: SubjectLecture[];
  initialProgress?: string[];
  /** #544: the lecture route renders the detail view on the first paint. */
  initialLectureKey?: string | null;
}

function lectureIndexItemFrom(lecture: SubjectLecture): LectureIndexItem {
  return {
    key: lecture.lecture_key,
    label: lecture.lecture_label,
    order: lecture.order_index,
    counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
  };
}

export default function SubjectPageClient({
  initialSubject = null,
  initialLectures = [],
  initialProgress = [],
  initialLectureKey = null,
}: SubjectPageClientProps) {
  const params = useParams();
  const rawSubjectName = (params?.subject as string) || "";
  const locale = (params?.locale as string) || "ar";
  const lectureIdParam = params?.lectureId as string | undefined;

  const router = useRouter();
  const t = useTranslations("subjectPage");
  const { user, isAdmin } = useAuth();
  const { trackEvent } = useAnalytics();
  const isRTL = locale === "ar";
  const isDesktop = useIsDesktopRuntime();

  const {
    lectureFormData,
    setLectureFormData,
    showAddLectureForm,
    setShowAddLectureForm,
  } = useSubjectModals();

  const normalizedSubjectName = decodeURIComponent(rawSubjectName).replace(
    /-/g,
    " ",
  );

  const [loading, setLoading] = useState(!initialSubject);
  // #544: deep-linked lecture routes (server render passes initialLectureKey)
  // mount directly on LectureDetailView instead of flashing the dashboard
  // while a post-hydration effect resolves the param.
  const initialLecture = initialLectureKey
    ? initialLectures.find((l) => l.lecture_key === initialLectureKey) ?? null
    : null;
  const [selectedLecture, setSelectedLecture] = useState<LectureIndexItem | null>(
    () => (initialLecture ? lectureIndexItemFrom(initialLecture) : null),
  );
  const [selectedLectureForContent, setSelectedLectureForContent] = useState<{
    id: string;
    lecture_key: string;
    lecture_label?: string | null;
  } | null>(() =>
    initialLecture
      ? {
          id: initialLecture.id,
          lecture_key: initialLecture.lecture_key,
          lecture_label: initialLecture.lecture_label,
        }
      : null,
  );
  const [subjectLectures, setSubjectLectures] =
    useState<SubjectLecture[]>(initialLectures);
  // Spec 068 (#437): the resolved subject row's uuid — the quizzes fetch
  // anchors on it so exam linkage survives name/locale drift.
  const [subjectId, setSubjectId] = useState<string | null>(
    initialSubject?.id ?? null,
  );
  // Subject-level exams for the dashboard section (incl. lecture-less
  // midterms/finals), fetched with the subject record.
  const [subjectExams, setSubjectExams] = useState<SubjectExamItem[]>([]);
  // #574: the exams list starts pending — the dashboard must not paint the
  // "no exams" empty state before the read settles, nor after it failed.
  const [subjectExamsLoading, setSubjectExamsLoading] = useState(true);
  const [subjectExamsError, setSubjectExamsError] = useState(false);

  // Video and Progress State
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [activeVideoTitle, setActiveVideoTitle] = useState<string | null>(null);
  const [isTheatreMode, setIsTheatreMode] = useState(false);
  const [completedContent, setCompletedContent] = useState<Set<string>>(
    new Set(initialProgress),
  );

  const {
    handleAddLecture,
    loading: isSavingLecture,
    setNewLecture,
  } = useManageLectures({
    show: showAddLectureForm,
    subjectName: normalizedSubjectName,
    standardizedSubject: normalizedSubjectName,
  });

  const lecturesIndexForHook = useMemo(
    () =>
      subjectLectures.map((l) => ({
        id: l.id,
        title: l.lecture_label,
        lecture_key: l.lecture_key,
      })),
    [subjectLectures],
  );

  const {
    summaries,
    videos,
    files,
    quizzes,
    loading: contentLoading,
    isError: contentError,
  } = useLectureContent({
    show: !!selectedLectureForContent,
    subject: normalizedSubjectName,
    subjectId,
    lecture: selectedLectureForContent,
    lecturesIndex: lecturesIndexForHook,
  });

  const explanationItems = useMemo(
    () => [...summaries, ...videos],
    [summaries, videos],
  );

  const lectureIndex: LectureIndexItem[] = useMemo(() => {
    return subjectLectures.map((l) => ({
      key: l.lecture_key,
      label: l.lecture_label,
      order: l.order_index,
      counts: {
        summaries: 0,
        videos: 0,
        files: 0,
        exams: 0,
      },
    }));
  }, [subjectLectures]);

  const [dashboardData, setDashboardData] = useState(() =>
    initialSubject
      ? dashboardFromRow(initialSubject)
      : {
          name: "",
          nameEn: "" as string | null,
          professor: "",
          professorAr: "" as string | null,
          professorGender: "male" as "male" | "female",
          description: "",
          descriptionAr: "" as string | null,
          progress: 0,
          schedule: "",
          nextLecture: "",
          totalLectures: "0/0",
        },
  );

  // Subject-level exams (spec 068) — kept as a client island: the e2e specs
  // for the exam linkage mock this query in the browser, and the section sits
  // below the dashboard hero, so it never blocks the first paint.
  const fetchSubjectExams = useCallback(async (id: string) => {
    setSubjectExamsLoading(true);
    setSubjectExamsError(false);
    try {
      const { data, error } = await supabase
        .from("quizzes")
        .select("id,title,created_at,quiz_questions(count)")
        .eq("subject_id", id)
        .eq("status", "approved")
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      setSubjectExams(
        (
          (data || []) as Array<{
            id: string;
            title: string;
            created_at: string | null;
            quiz_questions?: { count: number }[];
          }>
        ).map((row) => ({
          id: row.id,
          title: row.title,
          created_at: row.created_at,
          questionCount: Number(row.quiz_questions?.[0]?.count ?? 0),
        })),
      );
    } catch (error) {
      logger.error("Error fetching subject exams", error);
      setSubjectExams([]);
      setSubjectExamsError(true);
    } finally {
      setSubjectExamsLoading(false);
    }
  }, []);

  const fetchSubjectData = useCallback(async () => {
    try {
      setLoading(true);
      setSubjectExamsLoading(true);
      setSubjectExamsError(false);
      // Fetch subject details
      const { data: subjectData, error: subjectError } = await supabase
        .from("subjects")
        .select("*")
        .eq("name", normalizedSubjectName)
        .single();

      if (subjectError) throw subjectError;

      if (subjectData) {
        setSubjectId(subjectData.id);
        setDashboardData({
          name: subjectData.name,
          nameEn: subjectData.name_en || null,
          professor: subjectData.professor || "",
          professorAr: subjectData.professor_ar || null,
          professorGender:
            (subjectData.professor_gender as "male" | "female") || "male",
          description: subjectData.description || "",
          descriptionAr: subjectData.description_ar || null,
          progress: 0, // This would normally be calculated from user progress
          schedule: subjectData.schedule || "",
          nextLecture: subjectData.location || "",
          totalLectures: "0/0",
        });

        // Fetch lectures for this subject
        const { data: lectures, error: lecturesError } = await supabase
          .from("subject_lectures")
          .select("*")
          .eq("subject", normalizedSubjectName)
          .order("order_index", { ascending: true });

        if (lecturesError) throw lecturesError;
        const fetchedLectures = (lectures || []) as SubjectLecture[];
        setSubjectLectures(fetchedLectures);

        // Spec 068 (#437): subject-level exams for the dashboard section —
        // approved rows anchored on subject_id (incl. lecture-less exams).
        const { data: subjectExamsData, error: subjectExamsError } =
          await supabase
            .from("quizzes")
            .select("id,title,created_at,quiz_questions(count)")
            .eq("subject_id", subjectData.id)
            .eq("status", "approved")
            .order("created_at", { ascending: false })
            .limit(200);
        if (subjectExamsError) throw subjectExamsError;
        setSubjectExams(
          (
            (subjectExamsData || []) as Array<{
              id: string;
              title: string;
              created_at: string | null;
              quiz_questions?: { count: number }[];
            }>
          ).map((row) => ({
            id: row.id,
            title: row.title,
            created_at: row.created_at,
            questionCount: Number(row.quiz_questions?.[0]?.count ?? 0),
          })),
        );

        // If lectureIdParam is present, select that lecture automatically
        if (lectureIdParam) {
          const targetLec = fetchedLectures.find(
            (l) => l.lecture_key === lectureIdParam,
          );
          if (targetLec) {
            setSelectedLecture({
              key: targetLec.lecture_key,
              label: targetLec.lecture_label,
              order: targetLec.order_index,
              counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
            });
            setSelectedLectureForContent({
              id: targetLec.id,
              lecture_key: targetLec.lecture_key,
              lecture_label: targetLec.lecture_label,
            });
          }
        }
      }
    } catch (error) {
      logger.error("Error fetching subject data", error);
      setSubjectExamsError(true);
      toast.error(t("errorLoadingSubject"));
    } finally {
      setLoading(false);
      setSubjectExamsLoading(false);
    }
  }, [normalizedSubjectName, t, lectureIdParam]);

  useEffect(() => {
    // Server payload present (issue #428): the subjects -> lectures -> exams
    // chain already ran during the render, so the client does not re-fetch.
    if (initialSubject) return;
    fetchSubjectData();
  }, [fetchSubjectData, initialSubject]);

  // Sync selected lecture when lectureIdParam changes (for browser back/forward)
  useEffect(() => {
    if (subjectLectures.length > 0) {
      if (lectureIdParam) {
        const targetLec = subjectLectures.find(
          (l) => l.lecture_key === lectureIdParam,
        );
        if (targetLec && selectedLecture?.key !== lectureIdParam) {
          setSelectedLecture({
            key: targetLec.lecture_key,
            label: targetLec.lecture_label,
            order: targetLec.order_index,
            counts: { summaries: 0, videos: 0, files: 0, exams: 0 },
          });
          setSelectedLectureForContent({
            id: targetLec.id,
            lecture_key: targetLec.lecture_key,
            lecture_label: targetLec.lecture_label,
          });
        }
      } else {
        setSelectedLecture(null);
        setSelectedLectureForContent(null);
      }
    }
  }, [lectureIdParam, subjectLectures, selectedLecture?.key]);

  // YouTube Utility
  const getYouTubeId = useCallback((url: string) => {
    const regExp =
      /^.*(?:youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/;
    const match = url.match(regExp);
    return match && match[1].length === 11 ? match[1] : null;
  }, []);

  // Fetch User Progress
  const fetchUserProgress = useCallback(async () => {
    if (!user) return;
    try {
      const { data, error } = await supabase
        .from("user_progress")
        .select("content_id")
        .eq("user_id", user.id);

      if (error) throw error;
      setCompletedContent(
        new Set((data || []).map((p: { content_id: string }) => p.content_id)),
      );
    } catch (error) {
      logger.error("Error fetching user progress", error);
    }
  }, [user]);

  useEffect(() => {
    // Same server payload carries user_progress; skip the duplicate fetch the
    // slim-user -> session-user swap used to trigger.
    if (initialSubject) return;
    fetchUserProgress();
  }, [fetchUserProgress, initialSubject]);

  useEffect(() => {
    // Server payload present: the dashboard chain is gone, but the exams
    // island still loads its own section.
    if (!initialSubject) return;
    void fetchSubjectExams(initialSubject.id);
  }, [initialSubject, fetchSubjectExams]);

  // Handlers
  const handleToggleProgress = useCallback(
    async (contentId: string) => {
      if (!user) {
        toast.error(t("errors.mustLogin"));
        return;
      }

      const isCompleted = completedContent.has(contentId);
      const newCompleted = new Set(completedContent);

      try {
        if (isCompleted) {
          const { error } = await supabase
            .from("user_progress")
            .delete()
            .eq("user_id", user.id)
            .eq("content_id", contentId);
          if (error) throw error;
          newCompleted.delete(contentId);
        } else {
          const { error } = await supabase.from("user_progress").insert({
            user_id: user.id,
            content_id: contentId,
          });
          if (error) throw error;
          newCompleted.add(contentId);
        }
        setCompletedContent(newCompleted);
        // Surface the state change so the student has visible confirmation
        // (the toggle is otherwise silent — students can't tell if it stuck).
        toast.success(
          isCompleted
            ? t("progress.unmarked")
            : t("progress.markedComplete"),
        );
      } catch (error) {
        logger.error("Error toggling progress", error);
        toast.error(t("errors.updateProgressFailed"));
      }
    },
    [user, completedContent, t],
  );

  // Spec 068 (#437): quiz items previously fell through (video/file only) —
  // the lecture panel's "Start Challenge" was a silent no-op. Route them to
  // the same /quiz-play/[quizId] flow the global exams page uses.
  const handleViewContent = useCallback(
    (item: ContentItem) => {
      if (item.type === "quiz" && item.id) {
        router.push(`/${locale}/quiz-play/${item.id}`);
      } else if (item.type === "video") {
        setActiveVideoUrl(item.url || null);
        setActiveVideoTitle(item.title);
        // Scroll to top to see video player
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (item.file_url) {
        trackFileDownload({ id: item.id, title: item.title, fileUrl: item.file_url });
        window.open(item.file_url, "_blank", "noopener,noreferrer");
      }
    },
    [locale, router],
  );

  // Shape the desktop workspace input from the subject lectures list.
  // Counts are omitted — the upstream subject fetch doesn't carry them,
  // and the sidebar renders count badges only for populated values.
  const workspaceLectures: WorkspaceLecture[] = useMemo(
    () =>
      subjectLectures.map((l) => ({
        id: l.id,
        title: l.lecture_label,
        ordinal: l.order_index,
        lectureKey: l.lecture_key,
      })),
    [subjectLectures],
  );

  // Workspace initial-id: prefer a lecture already open via the URL param;
  // otherwise the StudyWorkspace falls back to the first lecture.
  const workspaceInitialId = selectedLectureForContent?.id ?? null;

  // D1 fix (audit 2026-09-08) — without this callback the StudyWorkspace
  // cannot trigger a content fetch when the user clicks a sidebar row.
  // `useLectureContent` only fires when `selectedLectureForContent` is set
  // (apps/web/src/hooks/useLectureContent.ts:42-43), so the host page must
  // own the state-machine handoff between the workspace's internal
  // selection and the content hook's lecture argument.
  const handleWorkspaceLectureSelect = useCallback((lectureId: string) => {
    const target = subjectLectures.find((l) => l.id === lectureId);
    if (!target) return;
    setSelectedLectureForContent({
      id: target.id,
      lecture_key: target.lecture_key,
      lecture_label: target.lecture_label,
    });
  }, [subjectLectures]);

  // Active lecture with its first matching file URL attached, used by
  // the embedded reader. Without a lecture selected, documentUrl stays
  // undefined and the reader surfaces its no-document state.
  const activeWorkspaceLecture: WorkspaceLecture | null = useMemo(() => {
    if (!selectedLectureForContent) return null;
    const lec = workspaceLectures.find(
      (l) => l.id === selectedLectureForContent.id,
    );
    if (!lec) return null;
    const docFile = files.find((f) => !!f.file_url);
    if (!docFile?.file_url) return lec;
    return {
      ...lec,
      documentUrl: docFile.file_url,
      documentTitle: docFile.title,
    };
  }, [workspaceLectures, selectedLectureForContent, files]);

  const workspaceLecturesWithActiveDoc = useMemo(
    () =>
      activeWorkspaceLecture
        ? workspaceLectures.map((l) =>
            l.id === activeWorkspaceLecture.id ? activeWorkspaceLecture : l,
          )
        : workspaceLectures,
    [workspaceLectures, activeWorkspaceLecture],
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-dvh-safe">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand-blue"></div>
      </div>
    );
  }

  // Desktop surface — spec 005 study workspace (FR-001).
  // One window: lecture list / reader / assistant side by side.
  // The wrapper guarantees the workspace fills the available height below
  // the chrome; `flex-1` survives the outer Layout `grow` so the
  // page never overflows the viewport. `min-h-0` lets the flex chain
  // shrink past its content height (per spec 005 acceptance #1).
  if (isDesktop) {
    return (
      <div className="flex h-full w-full min-h-0 flex-col">
        <StudyWorkspace
          subjectName={normalizedSubjectName}
          lectures={workspaceLecturesWithActiveDoc}
          initialLectureId={workspaceInitialId ?? undefined}
          onSelectLecture={handleWorkspaceLectureSelect}
          currentContent={{
            summaries,
            videos,
            files,
            quizzes,
          }}
          contentLoading={contentLoading}
          user={user}
          trackEvent={trackEvent}
        />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {selectedLecture ? (
        <LectureDetailView
          isRTL={isRTL}
          locale={locale}
          isAdmin={isAdmin}
          user={user}
          subjectName={normalizedSubjectName}
          selectedLecture={selectedLecture}
          explanationItems={explanationItems}
          homeworkItems={files}
          examItems={quizzes}
          contentLoading={contentLoading}
          contentError={contentError}
          activeVideoUrl={activeVideoUrl}
          activeVideoTitle={activeVideoTitle}
          isTheatreMode={isTheatreMode}
          completedContent={completedContent}
          tSubjectPage={t}
          getYouTubeId={getYouTubeId}
          onBackToSubjects={() => router.push(`/${locale}/subjects`)}
          onBackToLectures={() => {
            router.push(`/${locale}/subjects/${rawSubjectName}`, {
              scroll: false,
            });
            setSelectedLecture(null);
            setActiveVideoUrl(null);
          }}
          onToggleTheatreMode={() => setIsTheatreMode((prev) => !prev)}
          onCloseVideo={() => setActiveVideoUrl(null)}
          onToggleProgress={handleToggleProgress}
          onViewContent={handleViewContent}
          onAddVideo={() => {
            if (isAdmin) {
              router.push(`/${locale}/add-video`);
            }
          }}
          onAddFile={() => {
            if (isAdmin) {
              router.push(`/${locale}/add-file`);
            }
          }}
          onAddExam={() => {
            if (isAdmin) {
              router.push(`/${locale}/quizzes`);
            }
          }}
        />
      ) : (
        <SubjectDashboard
          isRTL={isRTL}
          isAdmin={isAdmin}
          normalizedSubjectName={
            isRTL
              ? dashboardData.name
              : dashboardData.nameEn || dashboardData.name
          }
          dashboardData={dashboardData}
          lectureIndex={lectureIndex}
          tSubjectPage={t}
          onBackToSubjects={() => router.push(`/${locale}/subjects`)}
          onEditSubject={() => {}} // Handle edit subject
          onAddLecture={() => setShowAddLectureForm(true)}
          onAddExam={() => {
            if (isAdmin) {
              router.push(`/${locale}/quizzes`);
            }
          }}
          onPlayExam={(examId: string) => {
            router.push(`/${locale}/quiz-play/${examId}`);
          }}
          exams={subjectExams}
          examsLoading={subjectExamsLoading}
          examsError={subjectExamsError}
          onSelectLecture={(key) => {
            const lecUi = lectureIndex.find((l) => l.key === key);
            if (!lecUi) return;
            const lecDb = subjectLectures.find((l) => l.lecture_key === key);
            if (!lecDb) return;

            // Update URL to include the lecture ID for persistence and proper routing
            router.push(
              `/${locale}/subjects/${rawSubjectName}/lectures/${key}`,
              { scroll: false },
            );

            setSelectedLecture(lecUi);
            setSelectedLectureForContent({
              id: lecDb.id,
              lecture_key: lecDb.lecture_key,
              lecture_label: lecDb.lecture_label,
            });
            window.scrollTo({ top: 0, behavior: "smooth" });
          }}
        />
      )}

      {showAddLectureForm && (
        <AddLectureModal
          isOpen={showAddLectureForm}
          onClose={() => setShowAddLectureForm(false)}
          tSubjectPage={t}
          tCommon={t}
          lectureFormData={{
            title: lectureFormData.title,
            label: lectureFormData.label,
            key: lectureFormData.key,
            orderIndex: lectureFormData.orderIndex,
          }}
          setLectureFormData={(
            updater: (prev: typeof lectureFormData) => typeof lectureFormData,
          ) => setLectureFormData(updater)}
          getLectureInfoFromTitle={(title: string) => ({
            key:
              inferLectureKeyFromTitle(
                title,
                subjectLectures.map((l) => ({
                  id: l.id,
                  title: l.lecture_label,
                  lecture_key: l.lecture_key,
                })),
              ) || "other",
            label: title,
          })}
          isSavingLecture={isSavingLecture}
          onSaveLecture={async () => {
            setNewLecture({
              title: lectureFormData.title,
              orderIndex: lectureFormData.orderIndex,
            });
            await handleAddLecture();
            setShowAddLectureForm(false);
            fetchSubjectData();
          }}
          showMergeWarning={false}
          setShowMergeWarning={() => {}}
        />
      )}
    </div>
  );
}
