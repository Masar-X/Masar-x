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
  params: Promise<{ locale: string; subject: string }>;
}) {
  const { subject: rawSubject } = await params;
  const normalizedSubjectName = decodeURIComponent(rawSubject || "").replace(
    /-/g,
    " ",
  );

  const supabase = await createClient();
  const user = await getCachedUser();

  // Independent of the subject row: the viewer's progress.
  const [{ data: subjectRow }, progressResult] = await Promise.all([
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
  ]);

  // The lecture list is what the dashboard cannot paint without. The
  // subject-level exams stay a client island (see SubjectPageClient): their
  // e2e specs mock that query in the browser to keep the linkage assertions
  // deterministic, and the section renders below the fold.
  let lectures: unknown[] = [];
  if (subjectRow) {
    const lecturesResult = await supabase
      .from("subject_lectures")
      .select("*")
      .eq("subject", normalizedSubjectName)
      .order("order_index", { ascending: true });
    lectures = lecturesResult.data ?? [];
  }

  const progress = ((progressResult.data ?? []) as { content_id: string }[]).map(
    (row) => row.content_id,
  );

  return (
    <SubjectPageClient
      initialSubject={(subjectRow ?? null) as never}
      initialLectures={lectures as never}
      initialProgress={progress}
    />
  );
}
