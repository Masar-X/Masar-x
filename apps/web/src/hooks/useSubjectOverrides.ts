"use client";

import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useEffectiveSubjects } from "@/hooks/useEffectiveSubjects";
import {
  createSubjectOverride,
  deleteSubjectOverride,
  fetchSubjectOverrides,
  type SubjectOverrideAction,
  type SubjectOverrideRow,
  type SubjectOverrideTag,
} from "@/lib/supabase/subject-overrides";
import { logger } from "@/lib/logger";

/**
 * #530 — the term's subject overrides plus the writes behind them.
 *
 * The effective list is the read side (it already excludes hidden subjects and
 * carries the tag of every added one); this hook supplies the overrides
 * themselves so the subjects page can badge an added subject, offer "hide from
 * this term" on a cohort subject, and give a hidden subject a way back.
 *
 * Every write invalidates both queries: the override list and the effective
 * list, so the grid and the panel never disagree.
 */
export function useSubjectOverrides() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const {
    subjects: effectiveSubjects,
    loading: effectiveLoading,
    isError: effectiveError,
    academicYear,
    semester,
    refetch: refetchEffective,
  } = useEffectiveSubjects();

  const term = useMemo(
    () => ({ academicYear, semester }),
    [academicYear, semester],
  );

  const overridesQuery = useQuery({
    queryKey: ["subject-overrides", { userId: user?.id ?? null, ...term }],
    enabled: Boolean(user?.id),
    staleTime: 60 * 1000,
    queryFn: () => fetchSubjectOverrides(term),
  });

  const invalidate = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["subject-overrides"] }),
      queryClient.invalidateQueries({ queryKey: ["effective-subjects"] }),
    ]);
  }, [queryClient]);

  /** Retry both reads after a failure: the derived list and the overrides. */
  const refetch = useCallback(
    () => Promise.all([refetchEffective(), invalidate()]),
    [refetchEffective, invalidate],
  );

  const addMutation = useMutation({
    mutationFn: (input: { subjectId: string; tag: SubjectOverrideTag }) =>
      createSubjectOverride(term, { ...input, action: "add" }),
    onError: (error) => logger.error("Failed to add a subject override", error),
    onSettled: invalidate,
  });

  const hideMutation = useMutation({
    mutationFn: (input: { subjectId: string }) =>
      createSubjectOverride(term, { ...input, action: "hide" }),
    onError: (error) => logger.error("Failed to hide a subject", error),
    onSettled: invalidate,
  });

  const removeMutation = useMutation({
    mutationFn: (id: string) => deleteSubjectOverride(id),
    onError: (error) => logger.error("Failed to remove a subject override", error),
    onSettled: invalidate,
  });

  const overrides = useMemo<SubjectOverrideRow[]>(
    () => overridesQuery.data ?? [],
    [overridesQuery.data],
  );

  const bySubject = useMemo(() => {
    const map = new Map<string, SubjectOverrideRow>();
    for (const row of overrides) map.set(row.subject_id, row);
    return map;
  }, [overrides]);

  const added = useMemo(
    () => overrides.filter((row) => row.action === "add"),
    [overrides],
  );
  const hidden = useMemo(
    () => overrides.filter((row) => row.action === "hide"),
    [overrides],
  );

  const addSubject = useCallback(
    (subjectId: string, tag: SubjectOverrideTag) =>
      addMutation.mutateAsync({ subjectId, tag }),
    [addMutation],
  );

  const hideSubject = useCallback(
    (subjectId: string) => hideMutation.mutateAsync({ subjectId }),
    [hideMutation],
  );

  /** Remove an override: an added subject leaves the list, a hide comes back. */
  const undo = useCallback(
    (action: SubjectOverrideAction, subjectId: string) => {
      const row = bySubject.get(subjectId);
      if (!row || row.action !== action) return Promise.resolve();
      return removeMutation.mutateAsync(row.id);
    },
    [bySubject, removeMutation],
  );

  return {
    term,
    overrides,
    bySubject,
    added,
    hidden,
    effectiveSubjects,
    loading: effectiveLoading || overridesQuery.isLoading,
    isError: effectiveError || overridesQuery.isError,
    addSubject,
    hideSubject,
    undo,
    refetch,
    isSaving:
      addMutation.isPending ||
      hideMutation.isPending ||
      removeMutation.isPending,
  };
}
