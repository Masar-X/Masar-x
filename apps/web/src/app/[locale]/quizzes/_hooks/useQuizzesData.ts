import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { queryCache, cacheTTL } from "@/lib/queryCache";
import { logger } from "@/lib/logger";
import type { Quiz, Summary } from "@/types/database";
import type { LectureOption } from "@/components/quizzes/quiz-form/types";
import type { QuizFormData } from "../_types";

export function useQuizzesData(props: {
  isAdmin: boolean;
  summarySubject: string;
  summaryDepartment: string;
  /** Spec 068 (#437): the form's chosen subject uuid — drives the lecture options. */
  formSubjectId?: string | null;
}) {
  const { isAdmin, summarySubject, summaryDepartment, formSubjectId } = props;

  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [loading, setLoading] = useState(true);
  // #574: a failed quizzes read is its own state — the page must show an
  // error message instead of the "no exams found" empty state.
  const [isError, setIsError] = useState(false);
  const [summaries, setSummaries] = useState<Summary[]>([]);
  // Spec 068 (#437): lectures of the chosen subject — feeds the form's
  // optional lecture-link select (the summaries-select data pattern).
  const [lectures, setLectures] = useState<LectureOption[]>([]);

  const loadQuizzes = useCallback(
    async (skipCache = false) => {
      const cacheKey = `quizzes_all_admin_${isAdmin}`;
      if (!skipCache) {
        const cached = queryCache.get<Quiz[]>(cacheKey);
        if (cached) {
          setQuizzes(cached);
          setIsError(false);
          setLoading(false);
          return;
        }
      }

      try {
        setLoading(true);
        setIsError(false);
        // quiz_questions(count) feeds the listing card's question counter —
        // the row type has no questions field, so the card used to always
        // render "0 questions".
        let query = supabase
          .from("quizzes")
          .select("*, quiz_questions(count)");
        if (!isAdmin) {
          query = query.eq("status", "approved");
        }

        const { data, error } = await query.order("created_at", {
          ascending: false,
        });

        if (error) throw error;
        const dataRows = data || [];
        setQuizzes(dataRows);
        queryCache.set(cacheKey, dataRows, cacheTTL.quizzes || 1800000);
      } catch (err) {
        // surfaced via logger until an i18n key exists
        logger.error("Failed to load quizzes:", err);
        setIsError(true);
      } finally {
        setLoading(false);
      }
    },
    [isAdmin],
  );

  const fetchSummaries = useCallback(async () => {
    if (!summarySubject || !summaryDepartment) {
      setSummaries([]);
      return;
    }

    try {
      const { data, error } = await supabase
        .from("summaries")
        .select("*")
        .eq("subject", summarySubject)
        .eq("department", summaryDepartment)
        .eq("status", "approved");

      if (error) throw error;
      setSummaries(data || []);
    } catch (err) {
      // surfaced via logger until an i18n key exists
      logger.error("Failed to load summaries:", err);
    }
  }, [summarySubject, summaryDepartment]);

  useEffect(() => {
    loadQuizzes();
  }, [loadQuizzes]);

  useEffect(() => {
    fetchSummaries();
  }, [fetchSummaries]);

  useEffect(() => {
    let cancelled = false;
    async function loadLectures() {
      if (!formSubjectId) {
        setLectures([]);
        return;
      }
      try {
        const { data, error } = await supabase
          .from("subject_lectures")
          .select("id,lecture_label,order_index")
          .eq("subject_id", formSubjectId)
          .order("order_index", { ascending: true });
        if (error) throw error;
        if (!cancelled) {
          setLectures(
            (data || []).map(
              (l: { id: string; lecture_label: string }) => ({
                id: l.id,
                label: l.lecture_label,
              }),
            ),
          );
        }
      } catch (err) {
        logger.error("Failed to load subject lectures:", err);
        if (!cancelled) setLectures([]);
      }
    }
    loadLectures();
    return () => {
      cancelled = true;
    };
  }, [formSubjectId]);

  const saveQuiz = useCallback(
    async (args: {
      userId: string;
      formData: QuizFormData;
      editingQuiz: Quiz | null;
    }) => {
      const { userId, formData, editingQuiz } = args;

      const durationMinutesNum = formData.durationMinutes
        ? Number(formData.durationMinutes)
        : null;
      const durationSeconds =
        typeof durationMinutesNum === "number" &&
        !Number.isNaN(durationMinutesNum) &&
        durationMinutesNum > 0
          ? Math.round(durationMinutesNum * 60)
          : null;

      const descriptionData = {
        description: formData.description,
        department: formData.department,
        year: formData.year,
        subject: formData.subject,
      };
      const fullDescription = JSON.stringify(descriptionData);

      if (editingQuiz) {
        const { error: quizError } = await supabase
          .from("quizzes")
          .update({
            title: formData.title,
            description: fullDescription,
            summary_id: formData.summaryId || null,
            duration_seconds: durationSeconds,
            // Spec 068 (#437): anchor the exam on the subject (+ optional
            // lecture). The subject text feeds the spec-038 sync trigger;
            // subject_id/lecture_id are written directly.
            subject: formData.subject || null,
            subject_id: formData.subjectId || null,
            lecture_id: formData.lectureId || null,
          })
          .eq("id", editingQuiz.id);

        if (quizError) throw quizError;

        const { error: deleteError } = await supabase
          .from("quiz_questions")
          .delete()
          .eq("quiz_id", editingQuiz.id);

        if (deleteError) throw deleteError;

        const questionsToInsert = formData.questions.map((q, index) => ({
          quiz_id: editingQuiz.id,
          question: q.question,
          // Stored quiz content (Arabic true-false options written to
          // quiz_questions.options) — data, not UI copy; players select by
          // index. Do not "i18n" this (review 2026-11-07 d13).
          options: q.type === "true-false" ? ["صح", "خطأ"] : q.options,
          correct_answer: q.correctAnswer,
          explanation: q.explanation,
          image_url: q.imageUrl,
          order_index: index,
        }));

        const { error: questionsError } = await supabase
          .from("quiz_questions")
          .insert(questionsToInsert);

        if (questionsError) throw questionsError;

        return { created: false };
      }

      const { data: quiz, error: quizError } = await supabase
        .from("quizzes")
        .insert({
          title: formData.title,
          description: fullDescription,
          summary_id: formData.summaryId || null,
          // user_id is the column every live quizzes RLS policy checks;
          // created_by does not exist in the live table.
          user_id: userId,
          source_type: "manual",
          duration_seconds: durationSeconds,
          // Spec 068 (#437): subject/lecture anchoring (see the update branch).
          subject: formData.subject || null,
          subject_id: formData.subjectId || null,
          lecture_id: formData.lectureId || null,
          // Admin-authored content should not need self-moderation; student
          // submissions keep the DB default 'pending'.
          status: "approved",
        })
        .select()
        .single();

      if (quizError) throw quizError;

      const questionsToInsert = formData.questions.map((q, index) => ({
        quiz_id: quiz.id,
        question: q.question,
        // Canonical stored form for true-false (#278 H14) — identical to the
        // edit branch above. The form writes locale-dependent options
        // (`t("form.trueOption")`), so without this normalization an en-locale
        // question would store ["True","False"] and re-edit as multiple-choice
        // (edit-load detection reads the literal stored pair). Stored content
        // is data, not UI copy; players select by index.
        options: q.type === "true-false" ? ["صح", "خطأ"] : q.options,
        correct_answer: q.correctAnswer,
        explanation: q.explanation,
        image_url: q.imageUrl,
        order_index: index,
      }));

      const { error: questionsError } = await supabase
        .from("quiz_questions")
        .insert(questionsToInsert);

      if (questionsError) {
        // #278 H15: never strand an approved, question-less quiz (public
        // SELECT shows approved rows to everyone) — best-effort rollback of
        // the just-created quiz row, then surface the real error.
        await supabase.from("quizzes").delete().eq("id", quiz.id);
        throw questionsError;
      }

      return { created: true };
    },
    [],
  );

  const loadQuizForEdit = useCallback(async (quiz: Quiz) => {
    // Spec 040: quiz_questions SELECT no longer exposes correct_answer to
    // any client role — the admin edit path reads the full rows through the
    // admin-gated definer RPC (PR-1).
    const { data: questions, error } = await supabase.rpc(
      "admin_list_quiz_questions",
      { p_quiz_id: quiz.id },
    );

    if (error) throw error;

    let parsedDescription = quiz.description || "";
    let department = "";
    let year = "";
    let semester = "";
    let subject = "";

    try {
      const parsed = JSON.parse(quiz.description || "{}");
      if (typeof parsed === "object" && parsed !== null) {
        const obj = parsed as Record<string, unknown>;
        department = typeof obj.department === "string" ? obj.department : "";
        year = typeof obj.year === "string" ? obj.year : "";
        semester = obj.semester ? String(obj.semester) : "";
        subject = typeof obj.subject === "string" ? obj.subject : "";
        parsedDescription =
          typeof obj.description === "string" ? obj.description : "";
      }
    } catch {
      // ignore
    }

    const quizRecord = quiz as unknown as Record<string, unknown>;
    const durationSecondsRaw = quizRecord.duration_seconds;
    const durationMinutes =
      typeof durationSecondsRaw === "number"
        ? String(Math.round(durationSecondsRaw / 60))
        : "";

    const formData: QuizFormData = {
      title: quiz.title,
      description: parsedDescription,
      durationMinutes,
      department,
      year,
      semester,
      subject,
      subjectId: quiz.subject_id || "",
      lectureId: quiz.lecture_id || "",
      summaryId: quiz.summary_id || "",
      questions: (questions || []).map(
        (q: NonNullable<typeof questions>[number]) => {
          // Content-shape detection against STORED options — data literal,
          // not UI copy (see the insert site above).
          const isTrueFalse =
            Array.isArray(q.options) &&
            q.options.length === 2 &&
            q.options.includes("صح") &&
            q.options.includes("خطأ");
          return {
            question: q.question,
            options: q.options,
            correctAnswer: q.correct_answer,
            explanation: q.explanation || "",
            type: isTrueFalse ? "true-false" : "multiple-choice",
            imageUrl: q.image_url || "",
          };
        },
      ),
    };

    return { formData };
  }, []);

  const deleteQuiz = useCallback(async (quizId: string) => {
    const { error } = await supabase.from("quizzes").delete().eq("id", quizId);
    if (error) throw error;
  }, []);

  return {
    quizzes,
    setQuizzes,
    loading,
    isError,
    loadQuizzes,
    summaries,
    setSummaries,
    lectures,
    fetchSummaries,
    saveQuiz,
    loadQuizForEdit,
    deleteQuiz,
  };
}
