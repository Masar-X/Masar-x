// Spec 071 (#465): provenance of a piece of subject material.
//
// `summaries.source` is the only truthful signal. A row loaded before the
// migration, a stale cached row, or any unknown value is community: official is
// something a doctor or admin has to assert, never a default.

export type MaterialSource = "official" | "community";

/** The fields the split and the badge need; both the hook's ContentItem and
 *  the lecture-detail projection satisfy it. */
export interface MaterialSummaryRow {
  id: string;
  title: string;
  status?: string | null;
  created_at: string;
  source?: "official" | "community" | null;
  user_id?: string | null;
  verified_by?: string | null;
}

export type ProvenanceBadge = "doctor" | "faculty";

export function materialSourceOf(row: { source?: string | null }): MaterialSource {
  return row.source === "official" ? "official" : "community";
}

export function splitSummariesBySource<T extends { source?: string | null }>(
  rows: T[],
): { official: T[]; community: T[] } {
  const official: T[] = [];
  const community: T[] = [];
  for (const row of rows) {
    if (materialSourceOf(row) === "official") official.push(row);
    else community.push(row);
  }
  return { official, community };
}

/**
 * A badge only for an approved official row that records who verified it.
 * Self-verified means the author vouched for their own upload (a doctor's
 * self-published material); anything else went through an independent reviewer,
 * so the copy must not name a doctor who never signed in (spec 071 D1).
 */
export function provenanceBadge(row: MaterialSummaryRow): ProvenanceBadge | null {
  if (materialSourceOf(row) !== "official") return null;
  if (row.status !== "approved") return null;
  if (!row.verified_by) return null;
  return row.verified_by === row.user_id ? "doctor" : "faculty";
}
