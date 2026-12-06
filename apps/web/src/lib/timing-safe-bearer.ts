import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Constant-time bearer Authorization check.
 *
 * Replaces plain `authorization === \`Bearer ${secret}\`` comparisons in the
 * ops endpoints (/api/mcp, /api/health/db). Both routes run on the default
 * Node.js runtime (no `export const runtime` declared), so node:crypto is
 * available.
 *
 * Both sides are hashed to a fixed 32-byte digest before timingSafeEqual:
 * (a) timingSafeEqual requires equal-length buffers (it throws otherwise),
 * (b) hashing keeps the comparison time independent of the attacker-chosen
 * header length, so header length cannot leak secret length via the
 * length-check short-circuit.
 */

export function timingSafeBearerMatches(
  authorization: string | null | undefined,
  secret: string,
): boolean {
  if (!authorization) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`));
}
