#!/usr/bin/env node
/**
 * Schema migration sync helper (#554, spec 078).
 *
 * Modes:
 *   1. Local inspection (no --url):
 *        node scripts/check-migration-sync.mjs
 *      Prints the repo's expected latest migration from supabase/migrations/
 *      and the idempotent SQL statement to record a hand-applied SQL Editor
 *      deploy in public.schema_migrations.
 *
 *   2. Deployed probe (--url <base-url> or MIGRATION_CHECK_URL):
 *        HEALTH_CHECK_SECRET=... node scripts/check-migration-sync.mjs --url https://masarx.vercel.app
 *      Calls GET <base-url>/api/health/db, prints expected vs applied, and
 *      exits 0 only when migrations.inSync === true (1 on mismatch or error).
 */
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const MIGRATION_FILENAME_RE = /^(\d{14})_(.+)\.sql$/;
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readRepoMigrations(root = repoRoot) {
  const migrationsDir = path.join(root, "supabase", "migrations");
  if (!existsSync(migrationsDir)) {
    throw new Error(`Migrations directory not found: ${migrationsDir}`);
  }
  const items = [];
  for (const file of readdirSync(migrationsDir)) {
    const match = MIGRATION_FILENAME_RE.exec(file);
    if (!match) continue;
    const [, version, name] = match;
    items.push({ version, name, file });
  }
  items.sort((a, b) =>
    a.version === b.version
      ? a.file.localeCompare(b.file)
      : a.version.localeCompare(b.version),
  );
  return items;
}

export function formatRecordMigrationSql({ version, name }) {
  const escapedName = name.replace(/'/g, "''");
  return (
    `insert into public.schema_migrations (version, name)\n` +
    `values ('${version}', '${escapedName}')\n` +
    `on conflict (version) do update set name = excluded.name, applied_at = now();`
  );
}

function parseArgs(argv) {
  let url = process.env.MIGRATION_CHECK_URL ?? "";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--url" && argv[i + 1]) {
      url = argv[i + 1];
      i += 1;
    } else if (argv[i].startsWith("--url=")) {
      url = argv[i].slice("--url=".length);
    }
  }
  return { url: url.trim() };
}

async function probeHealthEndpoint(baseUrl, secret) {
  const target = new URL("/api/health/db", baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  const headers = { accept: "application/json" };
  if (secret) {
    headers.authorization = `Bearer ${secret}`;
  }

  const res = await fetch(target, { headers });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`Non-JSON response from ${target.toString()} (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
  return { status: res.status, url: target.toString(), body };
}

async function main() {
  const migrations = readRepoMigrations();
  if (migrations.length === 0) {
    console.error("[migration-sync] No timestamped SQL migrations found in supabase/migrations/.");
    process.exitCode = 1;
    return;
  }

  const latest = migrations[migrations.length - 1];
  const { url } = parseArgs(process.argv.slice(2));

  console.log(`[migration-sync] repo migrations: ${migrations.length}`);
  console.log(`[migration-sync] expected latest: ${latest.file} (version=${latest.version}, name=${latest.name})`);

  if (!url) {
    console.log("");
    console.log("If applied via Supabase MCP apply_migration or `supabase db push`, no extra SQL is needed.");
    console.log("If applied manually via SQL Editor, record it with:");
    console.log("");
    console.log(formatRecordMigrationSql(latest));
    return;
  }

  const secret = process.env.HEALTH_CHECK_SECRET?.trim() ?? "";
  const probe = await probeHealthEndpoint(url, secret);
  if (probe.status !== 200) {
    console.error(
      `[migration-sync] FAIL: ${probe.url} returned HTTP ${probe.status}: ${JSON.stringify(probe.body)}`,
    );
    process.exitCode = 1;
    return;
  }

  const report = probe.body?.migrations;
  if (!report || typeof report !== "object") {
    console.error(`[migration-sync] FAIL: ${probe.url} response did not include a migrations report.`);
    process.exitCode = 1;
    return;
  }

  const appliedLabel = report.applied
    ? `${report.applied.version}_${report.applied.name} (source=${report.applied.source})`
    : "none";
  const expectedLabel = report.expected
    ? `${report.expected.file}`
    : "unknown";

  console.log(`[migration-sync] deployed probe: status=${probe.body.status}, migrations.status=${report.status}`);
  console.log(`[migration-sync] deployed expected: ${expectedLabel}`);
  console.log(`[migration-sync] deployed applied:  ${appliedLabel}`);

  if (report.expected && report.expected.version !== latest.version) {
    console.warn(
      `[migration-sync] WARN: deployed build expects ${report.expected.version}, while local repo expects ${latest.version}.`,
    );
  }

  if (report.inSync === true) {
    console.log("[migration-sync] PASS: deployed database matches the deployed build's latest migration.");
    return;
  }

  console.error(
    `[migration-sync] FAIL: migration mismatch (status=${report.status}${report.reason ? `, reason=${report.reason}` : ""}${report.error ? `, error=${report.error}` : ""}).`,
  );
  process.exitCode = 1;
}

const isMain =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isMain) {
  try {
    await main();
  } catch (err) {
    console.error(`[migration-sync] ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
