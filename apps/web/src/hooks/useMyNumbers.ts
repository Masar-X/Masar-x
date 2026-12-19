import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { quizService } from "@/lib/quiz";

/**
 * #500 (spec 074): the two user-scoped reads behind the profile "My numbers"
 * section, run in parallel under existing RLS through the quizService
 * data-layer methods (the browser-client import ratchet keeps client
 * creation inside src/lib) — quiz_attempts (own rows with the
 * quizzes(subject) embed) and user_progress (own rows). No window filter: a
 * student's attempts are few and the trend buckets are computed client-side;
 * the (user_id, created_at DESC) index (spec 062) serves the scan.
 *
 * #421 convention: the cache entry is keyed by the signed-in user id and is
 * dropped by AuthContext on identity switch (see its removeQueries list).
 */
export default function useMyNumbers() {
  // #421: the numbers are per user, so the entry is keyed by the signed-in id.
  const { user } = useAuth();
  const userId = user?.id ?? null;

  return useQuery({
    queryKey: ["my-numbers", userId],
    staleTime: 5 * 60 * 1000, // Standardized to 5 minutes
    gcTime: 10 * 60 * 1000,
    queryFn: async () => {
      if (!userId) return null;

      const [attempts, progressIds] = await Promise.all([
        quizService.getMyAttempts(userId),
        quizService.getMyProgressIds(userId),
      ]);

      return { attempts, progressIds };
    },
  });
}
