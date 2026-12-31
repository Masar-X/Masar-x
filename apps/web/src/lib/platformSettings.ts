/**
 * Issue #587 — fallback platform default semester when the
 * `platform_settings.default_semester` row is absent (or its value is
 * malformed). Defined once so the context, the fallback hook and the admin UI
 * cannot drift apart.
 */
export const DEFAULT_FALLBACK_SEMESTER = 1;
