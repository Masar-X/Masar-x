import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import { inferLectureKeyFromTitle } from "@/utils/lecture-inference";
import { logger } from "@/lib/logger";
import { matchesLecture, resolveLectureKey } from "masarx-shared/lectures";

export interface ContentItem {
  id: string;
  title: string;
  subject: string;
  url?: string;
  file_url?: string;
  description?: string | null;
  language?: string;
  created_at: string;
  status?: string;
  /** Spec 071 (#465): summaries only. Missing/unknown values are community. */
  source?: "official" | "community" | null;
  /** Spec 071 (#465): summaries only — who published it, for the badge. */
  user_id?: string | null;
  /** Spec 071 (#465): summaries only — who verified it, for the badge. */
  verified_by?: string | null;
  lecture_key?: string | null;
  lecture_id?: string | null;
  type: "video" | "file" | "summary" | "quiz";
}

/**
 * Spec 071 (#465): the provenance columns ship with migration
 * 20261213120000_official_vs_community_material. A web deployment that lands
 * before the database migration must not lose the lecture panel, so a missing
 * column falls back to the legacy shape: every row then reads as community,
 * which is exactly what an un-migrated database holds.
 */
const SUMMARY_SELECT =
  "id,title,subject,status,created_at,lecture_key,lecture_id,source,user_id,verified_by";
const SUMMARY_SELECT_LEGACY =
  "id,title,subject,status,created_at,lecture_key,lecture_id";

export function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === "42703") return true;
  return typeof message === "string" && /column .* does not exist/i.test(message);
}

interface UseLectureContentProps {
  show: boolean;
  subject: string;
  /** Spec 068 (#437): subject uuid anchor (spec-038) — quizzes scope by it when present. */
  subjectId?: string | null;
  lecture: { id: string; lecture_key: string } | null;
  lecturesIndex: { id: string; title: string; lecture_key: string }[];
}

export function useLectureContent({
  show,
  subject,
  subjectId,
  lecture,
  lecturesIndex,
}: UseLectureContentProps) {
  const [loading, setLoading] = useState(false);
  const [summaries, setSummaries] = useState<ContentItem[]>([]);
  const [videos, setVideos] = useState<ContentItem[]>([]);
  const [files, setFiles] = useState<ContentItem[]>([]);
  const [quizzes, setQuizzes] = useState<ContentItem[]>([]);

  // The lecture's effective key: trimmed; empty falls back to "other"
  // (shared matcher, masarx-shared/lectures).
  const lectureKey = resolveLectureKey({ lecture_key: lecture?.lecture_key ?? "" });

  // #542: report loading on the first render of a newly selected lecture,
  // before the fetch effect fires, so the detail view never paints the
  // "no explanation content" empty state while content is still loading.
  const requestKey =
    show && subject && lecture
      ? `${subject}\u0000${lecture.id}\u0000${lectureKey}`
      : null;
  const [completedRequestKey, setCompletedRequestKey] = useState<string | null>(
    null,
  );
  // #574: remember which request failed so a failed read is a distinct state
  // from a settled empty one. Keying it to the request also clears it for free
  // when the student selects another lecture.
  const [failedRequestKey, setFailedRequestKey] = useState<string | null>(null);

  useEffect(() => {
    if (!show || !subject || !lecture) return;
    const currentRequestKey = requestKey;
    let ignore = false;

    async function fetchAll() {
      try {
        setLoading(true);

        // Spec 034 Track B (audit FETCH-1): scope each table to THIS
        // lecture server-side via lecture_id/lecture_key (composite index
        // `subject, lecture_id` covers the shape) instead of downloading
        // up to 1,700 subject rows and filtering client-side. Legacy rows
        // linked only by title inference cannot appear in a scoped query —
        // a scoped table that comes back EMPTY re-fetches broadly and
        // falls through to the full lectureMatch below.
        const lectureFilter = `lecture_id.eq.${lecture?.id},lecture_key.eq.${lectureKey}`;
        const fetchTable = async (
          table: "summaries" | "videos" | "files" | "quizzes",
          select: string,
          limit: number,
          subjectScope: { column: string; value: string },
        ): Promise<Omit<ContentItem, "type">[]> => {
          const scoped = await supabase
            .from(table)
            .select(select)
            .eq(subjectScope.column, subjectScope.value)
            .or(lectureFilter)
            .order("created_at", { ascending: false })
            .limit(limit);

          if (scoped.error) throw scoped.error;
          if ((scoped.data ?? []).length > 0) {
            return scoped.data as unknown as Omit<ContentItem, "type">[];
          }

          // Empty scoped result → legacy/inference-only rows may exist:
          // fall back to the historical broad fetch + client-side filter.
          const broad = await supabase
            .from(table)
            .select(select)
            .eq(subjectScope.column, subjectScope.value)
            .order("created_at", { ascending: false })
            .limit(limit);
          if (broad.error) throw broad.error;
          return broad.data as unknown as Omit<ContentItem, "type">[];
        };

        const fetchSummaries = async () => {
          try {
            return await fetchTable("summaries", SUMMARY_SELECT, 400, {
              column: "subject",
              value: subject,
            });
          } catch (provenanceError) {
            if (!isMissingColumnError(provenanceError)) throw provenanceError;
            logger.warn(
              "Summaries provenance columns are not migrated yet; reading the legacy shape",
            );
            return fetchTable("summaries", SUMMARY_SELECT_LEGACY, 400, {
              column: "subject",
              value: subject,
            });
          }
        };

        const [summariesData, videosData, filesData, quizzesData] =
          await Promise.all([
            fetchSummaries(),
            fetchTable(
              "videos",
              "id,title,subject,url,language,created_at,lecture_key,lecture_id",
              400,
              { column: "subject", value: subject },
            ),
            fetchTable(
              "files",
              "id,title,subject,file_url,description,created_at,lecture_key,lecture_id",
              400,
              { column: "subject", value: subject },
            ),
            // Spec 068 (#437): exams anchor on subject_id (uuid) when the page
            // resolved the subject row — the subject-text match drops rows on
            // name/locale drift. videos/files keep text scoping (no uuid column).
            fetchTable(
              "quizzes",
              "id,title,subject,description,created_at,lecture_key,lecture_id",
              500,
              subjectId
                ? { column: "subject_id", value: subjectId }
                : { column: "subject", value: subject },
            ),
          ]);

        // A newer selection may already have started while these queries ran.
        if (ignore) return;

        setFailedRequestKey(null);

        const lectureMatch = (row: { lecture_id?: string | null; lecture_key?: string | null; title: string; id: string }) => {
          // Tiers 1+2 (lecture_id first, then trimmed lecture_key vs the
          // lecture's resolved key; key-less rows never key-match) are the
          // shared matcher in masarx-shared/lectures — the same rules
          // mobile uses (T-012).
          if (lecture && matchesLecture(row, lecture)) return true;

          // 3. Inference fallback
          try {
            const inferredKey = inferLectureKeyFromTitle(
              row?.title || "",
              lecturesIndex,
            );
            return inferredKey === lectureKey;
          } catch (inferenceError) {
            // Inference is best-effort — log as warning rather than error to
            // reduce noise in Vercel/Sentry dashboards. The row simply won't
            // match this lecture; the next lecture (or admin re-fetch) will
            // re-evaluate it.
            logger.warn("Lecture inference failed for row", {
              rowId: row.id,
              error:
                inferenceError instanceof Error
                  ? inferenceError.message
                  : String(inferenceError),
            });
            return false;
          }
        };

        setSummaries(summariesData.map((s) => ({ ...s, type: 'summary' as const })).filter(lectureMatch));
        setVideos(videosData.map((v) => ({ ...v, type: 'video' as const })).filter(lectureMatch));
        setFiles(filesData.map((f) => ({ ...f, type: 'file' as const })).filter(lectureMatch));

        setQuizzes(quizzesData.map((q) => ({ ...q, type: 'quiz' as const })).filter(lectureMatch));
      } catch (e) {
        if (ignore) return;
        logger.error("Error fetching lecture content:", e);
        setFailedRequestKey(currentRequestKey);
        setSummaries([]);
        setVideos([]);
        setFiles([]);
        setQuizzes([]);
      } finally {
        if (!ignore) {
          setCompletedRequestKey(currentRequestKey);
          setLoading(false);
        }
      }
    }

    fetchAll();
    return () => { ignore = true; };
  }, [lecture, lectureKey, lecturesIndex, requestKey, show, subject, subjectId]);

  return {
    loading:
      loading || (requestKey !== null && completedRequestKey !== requestKey),
    isError: requestKey !== null && failedRequestKey === requestKey,
    summaries,
    videos,
    files,
    quizzes,
    setSummaries,
    setVideos,
    setFiles,
    setQuizzes,
    lectureKey,
  };
}
