import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslations } from "next-intl";

import { useAuth } from "../contexts/AuthContext";
import { logger } from "../lib/logger";
import {
  mistakeService,
  type MistakeStatus,
  type NewManualMistake,
  type StudentMistake,
} from "../lib/supabase/mistakes";

const QUERY_KEY = ["mistakes"] as const;

/**
 * Mistakes bank ("أخطائي"). The query fn first runs the server-side
 * sync_quiz_mistakes RPC (idempotent — materializes wrong answers from
 * finished quiz attempts) and then reads the caller's rows. Everything is
 * gated on an authenticated user; RLS scopes rows to auth.uid() anyway.
 */
export function useMistakes() {
  const t = useTranslations("mistakes");
  const { user, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();

  const { data: mistakes = [], isLoading: loading, isError } = useQuery<
    StudentMistake[]
  >({
    queryKey: QUERY_KEY,
    queryFn: () => mistakeService.listWithSync(),
    enabled: !!user && !authLoading,
    staleTime: 60 * 1000,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: QUERY_KEY });

  const addMutation = useMutation({
    mutationFn: (input: NewManualMistake) => {
      if (!user) throw new Error("Not authenticated");
      return mistakeService.addManual(user.id, input);
    },
    onSuccess: () => {
      invalidate();
      toast.success(t("addSuccess"));
    },
    onError: (error: unknown) => {
      logger.error("Failed to add mistake", error);
      toast.error(error instanceof Error ? error.message : t("addError"));
    },
  });

  const setStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: MistakeStatus }) =>
      mistakeService.setStatus(id, status),
    onSuccess: invalidate,
    onError: (error: unknown) => {
      logger.error("Failed to update mistake status", error);
      toast.error(t("statusError"));
    },
  });

  const noteMutation = useMutation({
    mutationFn: ({ id, note }: { id: string; note: string | null }) =>
      mistakeService.updateNote(id, note),
    onSuccess: invalidate,
    onError: (error: unknown) => {
      logger.error("Failed to update mistake note", error);
      toast.error(t("noteError"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => mistakeService.remove(id),
    onSuccess: () => {
      invalidate();
      toast.success(t("deleteSuccess"));
    },
    onError: (error: unknown) => {
      logger.error("Failed to delete mistake", error);
      toast.error(t("deleteError"));
    },
  });

  return {
    mistakes,
    loading,
    isError,
    refresh: invalidate,
    addMistake: (input: NewManualMistake) => addMutation.mutateAsync(input),
    isAdding: addMutation.isPending,
    setStatus: (id: string, status: MistakeStatus) =>
      setStatusMutation.mutateAsync({ id, status }),
    updateNote: (id: string, note: string | null) =>
      noteMutation.mutateAsync({ id, note }),
    deleteMistake: (id: string) => deleteMutation.mutateAsync(id),
  };
}
