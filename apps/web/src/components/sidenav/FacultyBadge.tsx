interface FacultyBadgeProps {
  /** The active preset's display name, or null for core branding. */
  facultyName: string | null;
}

/**
 * Faculty sub-brand chip (#277) — spec 052's nav deferral. Presentational:
 * the caller resolves the preset strings (the Footer pattern). Core
 * deployments render nothing at all (byte-identical contract); preset
 * deployments render a small text chip with the faculty display name.
 * No icon by design — presets carry no icon field and BRANDING §7 marks
 * stay untouched.
 */
export function FacultyBadge({ facultyName }: FacultyBadgeProps) {
  if (!facultyName) return null;
  return (
    <span
      title={facultyName}
      className="inline-flex max-w-[120px] items-center rounded-full border border-brand-blue/30 bg-brand-blue/10 px-2 py-0.5 text-[10px] font-bold text-brand-blue dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-cyan-300"
    >
      <span className="min-w-0 truncate">{facultyName}</span>
    </span>
  );
}
