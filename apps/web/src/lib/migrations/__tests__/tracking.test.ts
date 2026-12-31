import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compareMigrationState,
  findLatestMigrationFromFilenames,
  getExpectedLatestMigration,
  isMissingTrackingRpcError,
  normalizeAppliedMigrationRow,
  parseMigrationFilename,
  type AppliedMigration,
  type ExpectedMigration,
} from "../tracking";

const EXPECTED: ExpectedMigration = {
  version: "20261231000000",
  name: "schema_migrations_tracking",
  file: "20261231000000_schema_migrations_tracking.sql",
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("parseMigrationFilename & findLatestMigrationFromFilenames", () => {
  it("parses valid timestamp-prefixed SQL filenames", () => {
    expect(
      parseMigrationFilename("20261227130000_student_effective_subjects.sql"),
    ).toEqual({
      version: "20261227130000",
      name: "student_effective_subjects",
      file: "20261227130000_student_effective_subjects.sql",
    });
  });

  it("ignores README, non-SQL files, and malformed version prefixes", () => {
    expect(parseMigrationFilename("README.md")).toBeNull();
    expect(parseMigrationFilename("001_legacy.sql")).toBeNull();
    expect(parseMigrationFilename("20261231000000.sql")).toBeNull();
    expect(parseMigrationFilename("20261231000000_notes.txt")).toBeNull();
  });

  it("picks the lexically highest migration regardless of input order", () => {
    const latest = findLatestMigrationFromFilenames([
      "README.md",
      "20261229120000_mistake_review_mode.sql",
      "20261031000000_baseline.sql",
      "20261231000000_schema_migrations_tracking.sql",
      "20261227130000_student_effective_subjects.sql",
    ]);
    expect(latest).toEqual(EXPECTED);
  });

  it("returns null when no valid migration files exist", () => {
    expect(findLatestMigrationFromFilenames(["README.md", ".gitkeep"])).toBeNull();
  });
});

describe("getExpectedLatestMigration", () => {
  it("prefers build-inlined env vars over filesystem scanning", () => {
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_VERSION", "20270105120000");
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_NAME", "future_feature");
    vi.stubEnv(
      "MASARX_EXPECTED_MIGRATION_FILE",
      "20270105120000_future_feature.sql",
    );

    expect(getExpectedLatestMigration()).toEqual({
      version: "20270105120000",
      name: "future_feature",
      file: "20270105120000_future_feature.sql",
    });
  });

  it("synthesizes filename when only env version and name are provided", () => {
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_VERSION", "20270105120000");
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_NAME", "future_feature");
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_FILE", "");

    expect(getExpectedLatestMigration()).toEqual({
      version: "20270105120000",
      name: "future_feature",
      file: "20270105120000_future_feature.sql",
    });
  });

  it("falls back to reading supabase/migrations/ from disk when env vars are unset", () => {
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_VERSION", "");
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_NAME", "");
    vi.stubEnv("MASARX_EXPECTED_MIGRATION_FILE", "");

    const expected = getExpectedLatestMigration();
    expect(expected).not.toBeNull();
    if (!expected) return;
    expect(expected.version).toMatch(/^\d{14}$/);
    expect(expected.version >= "20261231000000").toBe(true);
  });
});

describe("normalizeAppliedMigrationRow & isMissingTrackingRpcError", () => {
  it("normalizes PostgREST array payloads", () => {
    expect(
      normalizeAppliedMigrationRow([
        {
          version: "20261231000000",
          name: "schema_migrations_tracking",
          source: "public.schema_migrations",
        },
      ]),
    ).toEqual({
      version: "20261231000000",
      name: "schema_migrations_tracking",
      source: "public.schema_migrations",
    });
  });

  it("normalizes a single object payload and defaults missing source", () => {
    expect(
      normalizeAppliedMigrationRow({
        version: "20261231000000",
        name: "schema_migrations_tracking",
      }),
    ).toEqual({
      version: "20261231000000",
      name: "schema_migrations_tracking",
      source: "unknown",
    });
  });

  it("returns null for empty arrays, null, or missing version", () => {
    expect(normalizeAppliedMigrationRow([])).toBeNull();
    expect(normalizeAppliedMigrationRow(null)).toBeNull();
    expect(normalizeAppliedMigrationRow([{ name: "no_version" }])).toBeNull();
  });

  it("recognizes PostgREST PGRST202 and Postgres 42883 missing-function errors", () => {
    expect(isMissingTrackingRpcError({ code: "PGRST202" })).toBe(true);
    expect(isMissingTrackingRpcError({ code: "42883" })).toBe(true);
    expect(
      isMissingTrackingRpcError({
        message:
          "Could not find the function public.get_latest_applied_migration in the schema cache",
      }),
    ).toBe(true);
    expect(
      isMissingTrackingRpcError({
        code: "42501",
        message: "permission denied",
      }),
    ).toBe(false);
  });
});

describe("compareMigrationState", () => {
  it("reports in_sync on exact version and name match", () => {
    const applied: AppliedMigration = {
      version: "20261231000000",
      name: "schema_migrations_tracking",
      source: "public.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toEqual({
      inSync: true,
      status: "in_sync",
      expected: EXPECTED,
      applied,
    });
  });

  it("reports in_sync on exact version match when ledger row has empty name", () => {
    const applied: AppliedMigration = {
      version: "20261231000000",
      name: "",
      source: "supabase_migrations.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toMatchObject({
      inSync: true,
      status: "in_sync",
    });
  });

  it("reports in_sync when MCP apply_migration stamps a later UTC version with the same name", () => {
    const applied: AppliedMigration = {
      version: "20261231143022",
      name: "schema_migrations_tracking",
      source: "supabase_migrations.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toEqual({
      inSync: true,
      status: "in_sync",
      expected: EXPECTED,
      applied,
    });
  });

  it("reports behind mismatch when database applied version is older than repo expected", () => {
    const applied: AppliedMigration = {
      version: "20261229120000",
      name: "mistake_review_mode",
      source: "supabase_migrations.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toEqual({
      inSync: false,
      status: "behind",
      expected: EXPECTED,
      applied,
      reason: "database_behind_repo",
    });
  });

  it("reports ahead mismatch when database has a newer migration with a different name", () => {
    const applied: AppliedMigration = {
      version: "20270105120000",
      name: "newer_unreleased_migration",
      source: "supabase_migrations.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toEqual({
      inSync: false,
      status: "ahead",
      expected: EXPECTED,
      applied,
      reason: "database_ahead_of_build",
    });
  });

  it("reports name mismatch when versions match but non-empty names differ", () => {
    const applied: AppliedMigration = {
      version: "20261231000000",
      name: "different_migration",
      source: "public.schema_migrations",
    };

    expect(compareMigrationState(EXPECTED, applied)).toEqual({
      inSync: false,
      status: "mismatch",
      expected: EXPECTED,
      applied,
      reason: "migration_name_mismatch",
    });
  });

  it("reports untracked when no migrations are recorded in the database", () => {
    expect(compareMigrationState(EXPECTED, null)).toEqual({
      inSync: false,
      status: "untracked",
      expected: EXPECTED,
      applied: null,
      reason: "no_migrations_recorded",
    });
  });

  it("reports unknown when build expected metadata is unavailable", () => {
    const applied: AppliedMigration = {
      version: "20261231000000",
      name: "schema_migrations_tracking",
      source: "public.schema_migrations",
    };

    expect(compareMigrationState(null, applied)).toEqual({
      inSync: false,
      status: "unknown",
      expected: null,
      applied,
      reason: "expected_migration_unavailable",
    });
  });
});
