"use client";

import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { academicYearOf } from "masarx-shared/progress";
import {
  fetchEffectiveSubjects,
  type EffectiveSubjectRow,
} from "@/lib/supabase/effective-subjects";
import { useAuth } from "../contexts/AuthContext";
import { useUserAcademic } from "@/hooks/useUserAcademic";
import { useEffectiveSemester } from "./useEffectiveSemester";
import { logger } from "../lib/logger";

/**
 * #529 — the effective subject list for the signed-in student and one term,
 * read from the single derived definition in the database
 * (`public.student_effective_subjects`): the cohort catalog plus the term's
 * adds minus the term's hides.
 *
 * Nothing here recomputes that list. Before this hook the dashboard, the
 * subjects page and the profile "My numbers" tile each derived it from a
 * level+semester catalog query, and the tile counted every attempt the student
 * had ever made against it, so it could read "5 of 3".
 */
export type EffectiveSubject = EffectiveSubjectRow;

interface UseEffectiveSubjectsParams {
  /** Override the term, for surfaces that show a term other than the current one. */
  academicYear?: number;
  semester?: number;
  /** Defer the fetch (e.g. until a dependent read has settled). Default true. */
  enabled?: boolean;
}

export function useEffectiveSubjects(params: UseEffectiveSubjectsParams = {}) {
  const { user } = useAuth();
  const { academic, loading: academicLoading } = useUserAcademic();
  const { effectiveSemester: resolvedSemester } = useEffectiveSemester(
    academic.semester,
  );

  const academicYear = params.academicYear ?? academicYearOf();
  const semester = params.semester ?? Number(resolvedSemester);

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: [
      "effective-subjects",
      { userId: user?.id ?? null, academicYear, semester },
    ],
    // A guest has no cohort and no overrides, so there is nothing to ask for.
    enabled: (params.enabled ?? true) && Boolean(user?.id) && !academicLoading,
    staleTime: 5 * 60 * 1000,
    queryFn: () => fetchEffectiveSubjects({ academicYear, semester }),
  });

  const refetchSubjects = useCallback(() => refetch(), [refetch]);

  return {
    subjects: data ?? [],
    loading: isLoading,
    isError,
    academicYear,
    semester,
    refetch: refetchSubjects,
  };
}

/** Log a failed effective-subject read once, without throwing at the caller. */
export function logEffectiveSubjectsError(error: unknown): void {
  logger.error("Failed to read the effective subject list", error);
}
