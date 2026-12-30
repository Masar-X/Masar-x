/**
 * Data-layer read for the effective subject list (#529).
 *
 * The single derived definition lives in the database
 * (`public.student_effective_subjects`): the cohort catalog for the student's
 * level plus the term's adds minus the term's hides. This module is the only
 * client-side caller of it, so no surface can drift from the database's answer.
 *
 * Lives under `src/lib/supabase/` because the browser-client import ratchet
 * (docs/ARCHITECTURE.md) keeps client creation inside the data layer.
 */
import { createClient } from "./client";

export interface EffectiveSubjectRow {
  subject_id: string;
  name: string;
  name_en: string | null;
  show_on_home: boolean;
  /** `cohort` for a catalog default, `added` for a subject the student added. */
  source: "cohort" | "added";
  /** Why an added subject is outside the cohort catalog; null for cohort rows. */
  tag: string | null;
}

export interface EffectiveSubjectTerm {
  /** Starting calendar year of the academic year (2026 = 2026/2027). */
  academicYear: number;
  semester: number;
}

export async function fetchEffectiveSubjects({
  academicYear,
  semester,
}: EffectiveSubjectTerm): Promise<EffectiveSubjectRow[]> {
  const supabase = createClient();
  const { data, error } = await supabase.rpc("student_effective_subjects", {
    p_academic_year: academicYear,
    p_semester: semester,
  });
  if (error) throw error;
  return (data ?? []) as EffectiveSubjectRow[];
}
