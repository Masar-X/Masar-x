/**
 * Data layer for term-scoped subject overrides (#530).
 *
 * Reads and writes public.student_subject_overrides. RLS scopes every row to
 * the signed-in student, so these calls carry no user id: the database decides
 * who the row belongs to. Lives under `src/lib/supabase/` because the browser
 * client import ratchet (docs/ARCHITECTURE.md) keeps client creation here.
 */
import { createClient } from "./client";

export type SubjectOverrideAction = "add" | "hide";
export type SubjectOverrideTag = "summer" | "elective" | "retake";

export interface SubjectOverrideRow {
  id: string;
  subject_id: string;
  academic_year: number;
  semester: number;
  action: SubjectOverrideAction;
  tag: SubjectOverrideTag | null;
}

export interface SubjectOverrideTerm {
  academicYear: number;
  semester: number;
}

export async function fetchSubjectOverrides({
  academicYear,
  semester,
}: SubjectOverrideTerm): Promise<SubjectOverrideRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase
    .from("student_subject_overrides")
    .select("id, subject_id, academic_year, semester, action, tag")
    .eq("academic_year", academicYear)
    .eq("semester", semester);
  if (error) throw error;
  return (data ?? []) as SubjectOverrideRow[];
}

export async function createSubjectOverride(
  term: SubjectOverrideTerm,
  input: {
    subjectId: string;
    action: SubjectOverrideAction;
    tag?: SubjectOverrideTag | null;
  },
): Promise<void> {
  const supabase = createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!user) throw new Error("not_authenticated");

  const { error } = await supabase.from("student_subject_overrides").upsert(
    {
      user_id: user.id,
      subject_id: input.subjectId,
      academic_year: term.academicYear,
      semester: term.semester,
      action: input.action,
      // A hide carries no tag: the column's check constraint rejects one.
      tag: input.action === "add" ? (input.tag ?? null) : null,
    },
    { onConflict: "user_id,subject_id,academic_year,semester" },
  );
  if (error) throw error;
}

export async function deleteSubjectOverride(id: string): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase
    .from("student_subject_overrides")
    .delete()
    .eq("id", id);
  if (error) throw error;
}
