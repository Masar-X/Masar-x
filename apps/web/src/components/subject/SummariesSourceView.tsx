"use client";

import { useState } from "react";
import { BadgeCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import { SummariesList } from "./LectureContentTabs";
import {
  provenanceBadge,
  splitSummariesBySource,
  type MaterialSource,
  type MaterialSummaryRow,
} from "./material";

interface SummariesSourceViewProps {
  summaries: MaterialSummaryRow[];
}

/**
 * Spec 071 (#465): the lecture's summaries split into Official Material and
 * Student Hub / Community. Segments, not colour: colour alone cannot carry a
 * legal distinction. The empty official segment is a real state with its own
 * copy and is never filled with community rows.
 */
export function SummariesSourceView({ summaries }: SummariesSourceViewProps) {
  const t = useTranslations("subjectPage");
  const { official, community } = splitSummariesBySource(summaries);
  // Default to official material when there is some; otherwise open on the
  // segment that actually has content.
  const [selected, setSelected] = useState<MaterialSource | null>(null);
  const active: MaterialSource = selected ?? (official.length > 0 ? "official" : "community");

  const segments: Array<{ id: MaterialSource; label: string; count: number }> = [
    { id: "official", label: t("material.official"), count: official.length },
    { id: "community", label: t("material.community"), count: community.length },
  ];

  return (
    <section className="space-y-4">
      <div
        role="tablist"
        aria-label={t("material.segmentsLabel")}
        className="inline-flex gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-900"
      >
        {segments.map((segment) => (
          <button
            key={segment.id}
            type="button"
            role="tab"
            id={`material-tab-${segment.id}`}
            aria-selected={active === segment.id}
            aria-controls={`material-panel-${segment.id}`}
            onClick={() => setSelected(segment.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
              active === segment.id
                ? "bg-white text-indigo-700 shadow-sm dark:bg-slate-700 dark:text-indigo-300"
                : "text-slate-600 dark:text-slate-300"
            }`}
          >
            {segment.label} ({segment.count})
          </button>
        ))}
      </div>

      {active === "official" ? (
        <div
          role="tabpanel"
          id="material-panel-official"
          aria-labelledby="material-tab-official"
        >
          <SummariesList
            summaries={official}
            t={t}
            emptyLabel={t("material.officialEmpty")}
            badgeLabel={(row) => {
              const badge = provenanceBadge(row);
              return badge ? t(`material.badges.${badge}`) : null;
            }}
            badgeIcon={<BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="material-panel-community"
          aria-labelledby="material-tab-community"
          className="space-y-3"
        >
          <p
            role="note"
            className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-900/20 dark:text-amber-200"
          >
            {t("material.communityNotice")}
          </p>
          <SummariesList
            summaries={community}
            t={t}
            emptyLabel={t("material.communityEmpty")}
          />
        </div>
      )}
    </section>
  );
}
