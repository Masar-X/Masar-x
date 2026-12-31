import { existsSync, readdirSync } from "node:fs";
import path from "node:path";

/**
 * Timestamp-prefixed Supabase migration filename: YYYYMMDDHHMMSS_<name>.sql
 * Matches the append-only baseline chain documented in supabase/migrations/README.md.
 */
export const MIGRATION_FILENAME_RE = /^(\d{14})_(.+)\.sql$/;
const MIGRATION_VERSION_RE = /^\d{14}$/;

export interface ExpectedMigration {
  version: string;
  name: string;
  file: string;
}

export interface AppliedMigration {
  version: string;
  name: string;
  source: string;
}

export type MigrationSyncStatus =
  | "in_sync"
  | "behind"
  | "ahead"
  | "mismatch"
  | "untracked"
  | "error"
  | "unknown";

export interface MigrationHealthReport {
  inSync: boolean;
  status: MigrationSyncStatus;
  expected: ExpectedMigration | null;
  applied: AppliedMigration | null;
  reason?: string;
  error?: string;
}

export function parseMigrationFilename(
  filename: string,
): ExpectedMigration | null {
  const match = MIGRATION_FILENAME_RE.exec(filename);
  if (!match) return null;
  const [, version, name] = match;
  return { version, name, file: filename };
}

export function findLatestMigrationFromFilenames(
  filenames: readonly string[],
): ExpectedMigration | null {
  let latest: ExpectedMigration | null = null;
  for (const filename of filenames) {
    const parsed = parseMigrationFilename(filename);
    if (!parsed) continue;
    if (
      !latest ||
      parsed.version > latest.version ||
      (parsed.version === latest.version && parsed.file > latest.file)
    ) {
      latest = parsed;
    }
  }
  return latest;
}

export function readLatestMigrationFromDir(
  dirPath: string,
): ExpectedMigration | null {
  if (!existsSync(dirPath)) return null;
  try {
    return findLatestMigrationFromFilenames(readdirSync(dirPath));
  } catch {
    return null;
  }
}

function findMigrationsDir(startDir: string): string | null {
  let current = path.resolve(startDir);
  for (let depth = 0; depth < 5; depth += 1) {
    const candidate = path.join(current, "supabase", "migrations");
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return null;
}

/**
 * Resolves the latest migration expected by this build.
 *
 * Resolution order:
 *   1. Build-inlined env vars populated by `apps/web/next.config.mjs` (works in
 *      Vercel serverless functions and Electron standalone builds where the
 *      monorepo `supabase/migrations/` directory is not packaged).
 *   2. Filesystem fallback scanning `supabase/migrations/` upward from `cwd`
 *      (used in Vitest and local dev without a prior build).
 */
export function getExpectedLatestMigration(
  cwd: string = process.cwd(),
): ExpectedMigration | null {
  // Literal property access is required so Next.js/Turbopack inline `nextConfig.env`.
  const envVersion = process.env.MASARX_EXPECTED_MIGRATION_VERSION?.trim();
  const envName = process.env.MASARX_EXPECTED_MIGRATION_NAME?.trim() ?? "";
  const envFile = process.env.MASARX_EXPECTED_MIGRATION_FILE?.trim();

  if (envVersion && MIGRATION_VERSION_RE.test(envVersion)) {
    const file =
      envFile && envFile.length > 0
        ? envFile
        : envName.length > 0
          ? `${envVersion}_${envName}.sql`
          : `${envVersion}.sql`;
    return { version: envVersion, name: envName, file };
  }

  const migrationsDir = findMigrationsDir(cwd);
  if (!migrationsDir) return null;
  return readLatestMigrationFromDir(migrationsDir);
}

/**
 * Normalizes the PostgREST RPC payload from `public.get_latest_applied_migration()`.
 * PostgREST returns a JSON array for `RETURNS TABLE` functions; accept a single
 * object as well for resilience against test stubs.
 */
export function normalizeAppliedMigrationRow(
  data: unknown,
): AppliedMigration | null {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row !== "object") return null;

  const record = row as Record<string, unknown>;
  const version =
    typeof record.version === "string" ? record.version.trim() : "";
  if (!version) return null;

  const name = typeof record.name === "string" ? record.name.trim() : "";
  const source =
    typeof record.source === "string" && record.source.trim().length > 0
      ? record.source.trim()
      : "unknown";

  return { version, name, source };
}

/**
 * Detects the specific PostgREST / Postgres error codes emitted when
 * `20261231000000_schema_migrations_tracking.sql` has not been applied to the
 * target database yet.
 */
export function isMissingTrackingRpcError(error: {
  code?: string | null;
  message?: string | null;
}): boolean {
  if (error.code === "PGRST202" || error.code === "42883") {
    return true;
  }
  const msg = (error.message ?? "").toLowerCase();
  return (
    msg.includes("get_latest_applied_migration") &&
    (msg.includes("could not find the function") ||
      msg.includes("does not exist"))
  );
}

/**
 * Compares the build's expected latest migration against the database's highest
 * recorded migration.
 *
 * Match rules:
 *   - Exact version match with empty or matching name -> `in_sync`.
 *   - Applied version > expected version with exact matching non-empty name ->
 *     `in_sync` (Supabase MCP `apply_migration` stamps UTC apply time >= repo
 *     filename timestamp while preserving the migration slug).
 *   - Applied version < expected version -> `behind` (database is missing
 *     migrations present in this build).
 *   - Applied version > expected version with a different/empty name -> `ahead`.
 *   - Exact version match with conflicting non-empty name -> `mismatch`.
 */
export function compareMigrationState(
  expected: ExpectedMigration | null,
  applied: AppliedMigration | null,
): MigrationHealthReport {
  if (!expected) {
    return {
      inSync: false,
      status: "unknown",
      expected: null,
      applied,
      reason: "expected_migration_unavailable",
    };
  }

  if (!applied) {
    return {
      inSync: false,
      status: "untracked",
      expected,
      applied: null,
      reason: "no_migrations_recorded",
    };
  }

  if (applied.version === expected.version) {
    if (applied.name === "" || applied.name === expected.name) {
      return {
        inSync: true,
        status: "in_sync",
        expected,
        applied,
      };
    }
    return {
      inSync: false,
      status: "mismatch",
      expected,
      applied,
      reason: "migration_name_mismatch",
    };
  }

  if (applied.version < expected.version) {
    return {
      inSync: false,
      status: "behind",
      expected,
      applied,
      reason: "database_behind_repo",
    };
  }

  if (applied.name !== "" && applied.name === expected.name) {
    return {
      inSync: true,
      status: "in_sync",
      expected,
      applied,
    };
  }

  return {
    inSync: false,
    status: "ahead",
    expected,
    applied,
    reason: "database_ahead_of_build",
  };
}
