import { createClient, getCachedUser } from "@/lib/supabase/server";
import SubjectPageClient from "./SubjectPageClient";

/**
 * Prototype for issue #428: the subject dashboard fetched subjects, then
 * lectures, then exams as three serial client queries after hydration.
 * Fetching them during the render removes the chain; the client component
 * keeps every interactive surface (modals, progress toggles, workspace).
 */
export default async function SubjectPage({
  params,
}: {
  params: Promise<{ locale: string; subject: string; lectureId?: string }>;
}) {
  const { subject: rawSubject, lectureId } = await params;
  const normalizedSubjectName = decodeURIComponent(rawSubject || "").replace(
    /-/g,
    " ",
  );

  const supabase = await createClient();
  const user = await getCachedUser();

  // #544: the lecture list, subject row and viewer progress are independent —
  // run them concurrently so the server render is one roundtrip deep instead
  // of two. The lecture list is what the dashboard cannot paint without. The
  // subject-level exams stay a client island (see SubjectPageClient): their
  // e2e specs mock that query in the browser to keep the linkage assertions
  // deterministic, and the section renders below the fold.
  const [{ data: subjectRow }, progressResult, lecturesResult] =
    await Promise.all([
      supabase
        .from("subjects")
        .select("*")
        .eq("name", normalizedSubjectName)
        .single(),
      user
        ? supabase
            .from("user_progress")
            .select("content_id")
            .eq("user_id", user.id)
        : Promise.resolve({ data: [] as { content_id: string }[] }),
      supabase
        .from("subject_lectures")
        .select("*")
        .eq("subject", normalizedSubjectName)
        .order("order_index", { ascending: true }),
    ]);

  const lectures = subjectRow ? lecturesResult.data ?? [] : [];
  const progress = ((progressResult.data ?? []) as { content_id: string }[]).map(
    (row) => row.content_id,
  );

  return (
    <SubjectPageClient
      initialSubject={(subjectRow ?? null) as never}
      initialLectures={lectures as never}
      initialProgress={progress}
      initialLectureKey={lectureId ?? null}
    />
  );
}
