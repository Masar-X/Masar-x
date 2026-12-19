import { useQuery } from "@tanstack/react-query";
import { quizService } from "@/lib/quiz";

/**
 * Lecture counts per subject (#500 block 3 denominator): ONE subject_lectures
 * read with `.in(subject, names)` grouped client-side by the quizService
 * data-layer method — never a per-subject query loop (spec 074 §6).
 * subject_lectures is public-read ("Anyone can view subject lectures"), so
 * the key is not user-scoped; the names come from the caller's useSubjects()
 * catalog (level+semester scoped).
 */
export default function useSubjectLectureCounts(subjectNames: string[]) {
  return useQuery<Record<string, number>>({
    queryKey: ["subject-lectures", subjectNames],
    enabled: subjectNames.length > 0,
    staleTime: 5 * 60 * 1000, // Standardized to 5 minutes
    gcTime: 10 * 60 * 1000,
    queryFn: () => {
      if (subjectNames.length === 0) return Promise.resolve({});
      return quizService.getSubjectLectureCounts(subjectNames);
    },
  });
}
