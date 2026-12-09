/**
 * Pilot instrumentation (#456, for the Dec 15 pilot in #455).
 *
 * The pilot is decided by two numbers, so the platform has to know which
 * survey link or WhatsApp group a student arrived from at the moment they
 * sign up. The source rides in the URL as `?src=<group-or-link>`, is captured
 * on any page by `PilotSourceCapture`, kept in a first-party cookie for a
 * week, and handed to Supabase as signup user metadata (`pilot_source`). The
 * database trigger `record_pilot_signup` copies it into `public.pilot_events`.
 *
 * Everything here is deliberately conservative: a source is only ever a short
 * slug, and a value that does not look like one is dropped rather than stored.
 */

export const PILOT_SOURCE_PARAM = "src";
export const PILOT_SOURCE_COOKIE = "pilot_source";
export const PILOT_SOURCE_MAX_LENGTH = 64;
/** One week: a link clicked today still counts if the student signs up on Sunday. */
export const PILOT_SOURCE_TTL_SECONDS = 7 * 24 * 60 * 60;

const SOURCE_SHAPE = /^[a-z0-9][a-z0-9._-]*$/;

/**
 * `group-2` and `survey.week1` survive; anything with spaces, slashes, Arabic
 * text or control characters is dropped. The database trigger enforces the
 * same rule again, so a client cannot widen it.
 */
export function sanitizePilotSource(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  if (!value) return null;
  const clipped = value.slice(0, PILOT_SOURCE_MAX_LENGTH);
  return SOURCE_SHAPE.test(clipped) ? clipped : null;
}

export function pilotSourceFromSearch(search: string): string | null {
  if (!search) return null;
  try {
    return sanitizePilotSource(new URLSearchParams(search).get(PILOT_SOURCE_PARAM));
  } catch {
    return null;
  }
}

export function pilotSourceFromCookie(cookie: string): string | null {
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.split("=");
    if (name?.trim() !== PILOT_SOURCE_COOKIE) continue;
    return sanitizePilotSource(decodeURIComponent(rest.join("=")));
  }
  return null;
}

export function buildPilotSourceCookie(source: string, secure: boolean): string {
  const attributes = ["Path=/", `Max-Age=${PILOT_SOURCE_TTL_SECONDS}`, "SameSite=Lax"];
  if (secure) attributes.push("Secure");
  return `${PILOT_SOURCE_COOKIE}=${encodeURIComponent(source)}; ${attributes.join("; ")}`;
}

/** Persists `?src=` when the page was opened from a survey link; returns the source. */
export function rememberPilotSource(search: string, doc: Document = document): string | null {
  const fromUrl = pilotSourceFromSearch(search);
  if (!fromUrl) return pilotSourceFromCookie(doc.cookie);
  const secure = doc.location?.protocol === "https:";
  doc.cookie = buildPilotSourceCookie(fromUrl, secure);
  return fromUrl;
}

/** The source to attach to a signup: the current URL first, then the stored cookie. */
export function currentPilotSource(doc: Document = document): string | null {
  return pilotSourceFromSearch(doc.location?.search ?? "") ?? pilotSourceFromCookie(doc.cookie);
}

/** Supabase `signUp` options carrying the source, or undefined when there is none. */
export function pilotSignupData(
  source: string | null,
): { data: { pilot_source: string } } | undefined {
  const clean = sanitizePilotSource(source);
  return clean ? { data: { pilot_source: clean } } : undefined;
}
