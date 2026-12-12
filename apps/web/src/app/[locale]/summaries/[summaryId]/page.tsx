import { createClient, getCachedUser } from "@/lib/supabase/server";
import { isAdminRole } from "@/lib/auth/roles";
import SummaryDetailClient from "./SummaryDetailClient";

/**
 * Prototype for issue #428: fetch the summary payload on the server so the
 * first HTML paint already carries the title, content, quiz link and
 * contributor, instead of three serial client queries after hydration.
 * RLS stays intact — the cookie-bound server client runs as the viewer, the
 * same pattern quiz-play uses (spec 033 Track A).
 */
export default async function SummaryDetailPage({
  params,
}: {
  params: Promise<{ locale: string; summaryId: string }>;
}) {
  const { summaryId } = await params;
  const supabase = await createClient();
  const user = await getCachedUser();
  const isAdmin = isAdminRole(
    (user?.app_metadata as { role?: string } | undefined)?.role,
  );

  const { data: summaryRow } = await supabase
    .from("summaries")
    .select("*")
    .eq("id", summaryId)
    .eq("status", "approved")
    .maybeSingle();

  // Everything below depends only on ids we already hold, so it runs in
  // parallel: contributor profile (needs summary.user_id), linked quiz and
  // reviews (both keyed by summaryId).
  const [profileResult, quizResult] = await Promise.all([
    summaryRow?.user_id
      ? supabase
          .from("profiles")
          .select("full_name, avatar_url, username")
          .eq("id", summaryRow.user_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    (() => {
      const quizQuery = supabase
        .from("quizzes")
        .select("*")
        .eq("summary_id", summaryId);
      return (isAdmin ? quizQuery : quizQuery.eq("status", "approved")).maybeSingle();
    })(),
  ]);

  const initialSummary = summaryRow
    ? { ...summaryRow, profiles: profileResult.data ?? null }
    : null;

  return (
    <SummaryDetailClient
      initialSummary={initialSummary as never}
      initialQuiz={(quizResult.data ?? null) as never}
    />
  );
}
