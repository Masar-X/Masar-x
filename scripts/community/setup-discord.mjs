#!/usr/bin/env node
// Masar X Discord setup — mirrors community/server-structure.md exactly.
//
// Zero dependencies: Node >= 18 with global fetch. Reads config from
// .tmp/discord.env (DISCORD_BOT_TOKEN, GUILD_ID) or the environment; the
// token is never printed. Create-only with name-collision checks, so it is
// safe to re-run. `--dry-run` prints the plan without writing anything.
//
// Run from the repo root: node scripts/community/setup-discord.mjs [--dry-run]

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = 'https://discord.com/api/v10';
const dryRun = process.argv.includes('--dry-run');

// Permission bits (BigInt) — keep the bot's granted set in step with the
// OAuth2 URL generated in the developer portal (named perms, no Administrator).
const CREATE_INSTANT_INVITE = 1n;
const MANAGE_CHANNELS = 16n;
const VIEW_CHANNEL = 1024n;
const SEND_MESSAGES = 2048n;
const MANAGE_MESSAGES = 8192n;
const MANAGE_ROLES = 268435456n;
const MOVE_MEMBERS = 16777216n;
const MODERATE_MEMBERS = 1099511627776n;
const MANAGE_THREADS = 140737488355328n;

const CHANNEL_TYPE_TEXT = 0;
const CHANNEL_TYPE_VOICE = 2;
const CHANNEL_TYPE_CATEGORY = 4;

// Blueprint — community/server-structure.md is the spec; keep in sync.
const ROLES = [
  {
    name: 'Maintainer',
    permissions: VIEW_CHANNEL | SEND_MESSAGES | MANAGE_MESSAGES | MANAGE_THREADS | MOVE_MEMBERS | MODERATE_MEMBERS,
  },
  { name: 'Contributor', permissions: 0n },
  { name: 'Member', permissions: 0n },
];

const CATEGORIES = ['Information', 'Community', 'Development'];

const CHANNELS = [
  { name: 'announcements', category: 'Information', staffOnlyPost: true },
  { name: 'introductions', category: 'Community' },
  { name: 'general', category: 'Community' },
  { name: 'dev-help', category: 'Development' },
  { name: 'pull-requests', category: 'Development', botFeed: true },
  { name: 'issues', category: 'Development', botFeed: true },
  { name: 'design', category: 'Development' },
];

const scriptDir = dirname(fileURLToPath(import.meta.url));

function loadConfig() {
  const env = { ...process.env };
  try {
    // .tmp/ is gitignored — the owner writes this file by hand; never log it.
    const raw = readFileSync(resolve(scriptDir, '../../.tmp/discord.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.+?)\s*$/);
      if (m && env[m[1]] === undefined) env[m[1]] = m[2];
    }
  } catch {
    // optional when the env vars are already set
  }
  return env;
}

const { DISCORD_BOT_TOKEN: token, GUILD_ID: guildId } = loadConfig();
if (!token || !guildId) {
  console.error('Missing DISCORD_BOT_TOKEN or GUILD_ID — set them in the environment or .tmp/discord.env.');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, path, body) {
  const res = await fetch(API + path, {
    method,
    headers: { Authorization: `Bot ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 429) {
    const { retry_after } = await res.json();
    console.log(`  rate limited — retrying in ${retry_after}s`);
    await sleep(retry_after * 1000);
    return api(method, path, body);
  }
  if (!res.ok) {
    throw new Error(`${method} ${path} → ${res.status}: ${await res.text()}`);
  }
  return res.status === 204 ? null : res.json();
}

async function main() {
  const guild = await api('GET', `/guilds/${guildId}`);
  console.log(`Server: "${guild.name}" (${guild.id})`);
  if (guild.name !== 'Masar X') console.log('  ⚠ name differs from the blueprint — continuing anyway');

  // --- Roles -------------------------------------------------------------
  const existingRoles = await api('GET', `/guilds/${guildId}/roles`);
  const roleId = new Map(existingRoles.map((r) => [r.name, r.id]));
  for (const role of ROLES) {
    if (roleId.has(role.name)) {
      console.log(`role @${role.name}: exists`);
      continue;
    }
    if (dryRun) {
      console.log(`role @${role.name}: WOULD create`);
      continue;
    }
    const created = await api('POST', `/guilds/${guildId}/roles`, {
      name: role.name,
      permissions: role.permissions.toString(),
    });
    roleId.set(role.name, created.id);
    console.log(`role @${role.name}: created`);
    await sleep(300);
  }

  const everyoneId = guildId;
  const maintainerId = roleId.get('Maintainer');
  const memberId = roleId.get('Member');

  // --- Categories + channels ----------------------------------------------
  const channels = await api('GET', `/guilds/${guildId}/channels`);
  // Keys are lowercased: Discord category names are capitalized in payloads
  // while blueprint names are lowercase, and a case mismatch would recreate
  // duplicates on every run.
  const byName = new Map(channels.map((c) => [c.name.toLowerCase(), c]));

  for (const name of CATEGORIES) {
    if (byName.has(name.toLowerCase())) continue;
    if (dryRun) {
      console.log(`category ${name}: WOULD create`);
      continue;
    }
    const cat = await api('POST', `/guilds/${guildId}/channels`, { name, type: CHANNEL_TYPE_CATEGORY });
    byName.set(cat.name, cat);
    console.log(`category ${name}: created`);
    await sleep(300);
  }

  // Re-list after category creation so parents resolve.
  const categories = new Map(
    (await api('GET', `/guilds/${guildId}/channels`))
      .filter((c) => c.type === CHANNEL_TYPE_CATEGORY)
      .map((c) => [c.name, c]),
  );

  for (const spec of CHANNELS) {
    const parent = categories.get(spec.category)?.id;
    const existing = byName.get(spec.name);
    if (existing) {
      if (existing.parent_id !== parent && parent) {
        if (dryRun) {
          console.log(`channel #${spec.name}: exists — WOULD move to ${spec.category}`);
        } else {
          await api('PATCH', `/channels/${existing.id}`, { parent_id: parent });
          console.log(`channel #${spec.name}: moved to ${spec.category}`);
        }
      } else {
        console.log(`channel #${spec.name}: exists`);
      }
      continue;
    }
    if (dryRun) {
      console.log(`channel #${spec.name}: WOULD create under ${spec.category}`);
      continue;
    }
    const ch = await api('POST', `/guilds/${guildId}/channels`, {
      name: spec.name,
      type: CHANNEL_TYPE_TEXT,
      parent_id: parent,
    });
    byName.set(ch.name, ch);
    console.log(`channel #${spec.name}: created under ${spec.category}`);
    await sleep(300);
  }

  // --- Permission overwrites ----------------------------------------------
  // Replaces overwrites wholesale — run BEFORE installing the GitHub app so
  // the app's own integration overwrite is not clobbered.
  const denyMemberPost = [
    { id: everyoneId, type: 0, allow: '0', deny: SEND_MESSAGES.toString() },
    ...(maintainerId ? [{ id: maintainerId, type: 0, allow: SEND_MESSAGES.toString(), deny: '0' }] : []),
  ];
  const special = CHANNELS.filter((c) => c.staffOnlyPost || c.botFeed);
  for (const spec of special) {
    const ch = byName.get(spec.name);
    if (!ch || dryRun) continue;
    await api('PATCH', `/channels/${ch.id}`, { permission_overwrites: denyMemberPost });
    console.log(`overwrites #${spec.name}: members read-only, staff can post`);
    await sleep(300);
  }

  // --- Assign @Member to the guild owner ------------------------------------
  // Listing all members needs the privileged GUILD_MEMBERS intent, which this
  // bot deliberately lacks; on a fresh server the owner is the only human.
  if (memberId && !dryRun) {
    try {
      const owner = await api('GET', `/guilds/${guildId}/members/${guild.owner_id}`);
      if (!owner.user.bot && !owner.roles.includes(memberId)) {
        await api('PATCH', `/guilds/${guildId}/members/${owner.user.id}`, { roles: [...owner.roles, memberId] });
        console.log(`role @Member assigned to ${owner.user.username} (owner)`);
      } else {
        console.log('role @Member: owner already has it');
      }
    } catch (err) {
      console.log(`  ⚠ @Member assignment skipped (non-fatal): ${err.message}`);
    }
  }

  // --- Wizard leftovers -----------------------------------------------------
  const fresh = await api('GET', `/guilds/${guildId}/channels`);
  const blueprintNames = new Set([...CATEGORIES.map((c) => c.toLowerCase()), ...CHANNELS.map((c) => c.name)]);
  for (const ch of fresh) {
    if (blueprintNames.has(ch.name.toLowerCase())) continue;
    if (ch.type === CHANNEL_TYPE_VOICE && ch.name.toLowerCase() === 'general') {
      console.log(`leftover wizard voice channel "General" (${ch.id}) — empty on a fresh server`);
      if (!dryRun) {
        await api('DELETE', `/channels/${ch.id}`);
        console.log('  deleted');
      }
      continue;
    }
    console.log(`leftover channel #${ch.name} (${ch.id}) — reported, not touched`);
  }

  // --- GitHub feed webhooks ---------------------------------------------------
  // One "GitHub" webhook per feed channel; the URL is a posting credential, so
  // it is written to .tmp/discord-webhooks.json (gitignored) for the gh CLI to
  // wire into the repository, and never printed.
  const feedChannels = CHANNELS.filter((c) => c.botFeed || c.staffOnlyPost).map((c) => c.name);
  const webhookUrls = {};
  if (!dryRun) {
    for (const name of feedChannels) {
      const ch = byName.get(name);
      if (!ch) continue;
      const hooks = await api('GET', `/channels/${ch.id}/webhooks`);
      let hook = hooks.find((w) => w.name === 'GitHub');
      if (!hook) {
        hook = await api('POST', `/channels/${ch.id}/webhooks`, { name: 'GitHub' });
        console.log(`webhook GitHub in #${name}: created`);
        await sleep(300);
      } else {
        console.log(`webhook GitHub in #${name}: exists`);
      }
      webhookUrls[name] = `https://discord.com/api/webhooks/${hook.id}/${hook.token}`;
    }
    if (Object.keys(webhookUrls).length > 0) {
      writeFileSync(resolve(scriptDir, '../../.tmp/discord-webhooks.json'), JSON.stringify(webhookUrls, null, 2));
    }
  }

  // --- Permanent invite ------------------------------------------------------
  const general = byName.get('general');
  let inviteUrl = null;
  if (!dryRun && general) {
    // Reuse an existing non-expiring invite instead of piling one up per run.
    const existing = await api('GET', `/channels/${general.id}/invites`);
    const permanent = existing.find((inv) => inv.max_age === 0 && !inv.revoked);
    if (permanent) {
      inviteUrl = `https://discord.gg/${permanent.code}`;
      console.log(`permanent invite: ${inviteUrl} (existing)`);
    } else {
      const inv = await api('POST', `/channels/${general.id}/invites`, { max_age: 0, max_uses: 0 });
      inviteUrl = `https://discord.gg/${inv.code}`;
      console.log(`permanent invite: ${inviteUrl}`);
    }
  }

  // --- Final state ------------------------------------------------------------
  const roles = await api('GET', `/guilds/${guildId}/roles`);
  const tree = await api('GET', `/guilds/${guildId}/channels`);
  console.log('\n=== Final state ===');
  for (const r of roles.filter((r) => ROLES.some((x) => x.name === r.name)).sort((a, b) => b.position - a.position)) {
    console.log(`  role  @${r.name} (position ${r.position})`);
  }
  for (const cat of tree.filter((c) => c.type === CHANNEL_TYPE_CATEGORY)) {
    console.log(`  [${cat.name}]`);
    for (const ch of tree.filter((c) => c.parent_id === cat.id)) {
      const flag = special.find((s) => s.name === ch.name) ? '  (staff-post only)' : '';
      console.log(`    #${ch.name}${flag}`);
    }
  }
  if (dryRun) console.log('\nDRY RUN — nothing was written.');
  else if (inviteUrl) console.log(`\nNext: paste the invite into community/README.md → ${inviteUrl}`);
}

main().catch((err) => {
  console.error(`FAILED: ${err.message}`);
  process.exit(1);
});
