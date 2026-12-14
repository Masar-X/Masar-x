// Validates the hand-traced 2026 vector masters and builds every SVG derivative.
//
// Source of truth (checked in, deterministic, no font or raster dependency):
//   promo_assets/brand-new/masarx-mark.svg    — square 512 x 512 canvas
//   promo_assets/brand-new/masarx-lockup.svg  — horizontal 1400 x 320 canvas
//
// Generated SVG derivatives:
//   promo_assets/brand-new/masarx-mark-mono.svg
//   promo_assets/brand-new/masarx-wordmark.svg
//   apps/web/public/masarx-mark.svg (verbatim mark)
//   apps/web/public/logo_lockup.svg (verbatim horizontal lockup)
//
// Verification PNGs are scratch only and are written to sandbox/brand-work/.
// No JPEG upscaling, ImageTracer palette, network request, or timestamp is used.
//
// Usage: node apps/web/scripts/brand/build-masters.mjs [--verify-only]

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../..");
const SRC = path.join(repoRoot, "promo_assets/brand-new");
const PUBLIC = path.join(repoRoot, "apps/web/public");
const WORK = path.join(repoRoot, "sandbox/brand-work");
const verifyOnly = process.argv.slice(2).includes("--verify-only");
const unknownArgs = process.argv.slice(2).filter((arg) => arg !== "--verify-only");
assert.equal(unknownArgs.length, 0, `unknown argument(s): ${unknownArgs.join(", ")}`);

const markPath = path.join(SRC, "masarx-mark.svg");
const lockupPath = path.join(SRC, "masarx-lockup.svg");
const markSvg = fs.readFileSync(markPath, "utf8");
const lockupSvg = fs.readFileSync(lockupPath, "utf8");

function viewBox(svg, name) {
  const match = svg.match(/viewBox="([^"]+)"/);
  assert.ok(match, `${name}: missing viewBox`);
  const values = match[1].trim().split(/\s+/).map(Number);
  assert.equal(values.length, 4, `${name}: viewBox must contain four numbers`);
  assert.ok(values.every(Number.isFinite), `${name}: viewBox contains a non-number`);
  return values;
}

// These groups deliberately contain paths only (no nested groups), which keeps
// extraction deterministic and makes master/lockup drift a hard build failure.
function extractGroup(svg, id) {
  const start = svg.indexOf(`<g id="${id}"`);
  assert.notEqual(start, -1, `missing #${id} group`);
  const end = svg.indexOf("</g>", start);
  assert.notEqual(end, -1, `unclosed #${id} group`);
  return svg.slice(start, end + 4);
}

function extractDefs(svg, id) {
  const match = svg.match(new RegExp(`<defs id="${id}">[\\s\\S]*?<\\/defs>`));
  assert.ok(match, `missing #${id} definitions`);
  return match[0];
}

function normalizeGroup(group) {
  return group.replace(/\s+/g, " ").replace(/> </g, "><").trim();
}

function validateSvg(svg, name) {
  assert.ok(svg.startsWith("<svg"), `${name}: missing SVG root`);
  assert.ok(svg.trimEnd().endsWith("</svg>"), `${name}: missing SVG close tag`);
  assert.ok(!/<(?:image|text|foreignObject)\b/i.test(svg), `${name}: raster, text, or foreignObject content is forbidden`);
  assert.ok(!/<script\b/i.test(svg), `${name}: scripts are forbidden`);
  assert.ok(!/(?:href|src)="https?:/i.test(svg), `${name}: external resources are forbidden`);
  const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
  assert.equal(new Set(ids).size, ids.length, `${name}: duplicate SVG ids`);
  for (const match of svg.matchAll(/url\(#([^)]+)\)/g)) {
    assert.ok(ids.includes(match[1]), `${name}: unresolved paint url(#${match[1]})`);
  }
}

validateSvg(markSvg, "masarx-mark.svg");
validateSvg(lockupSvg, "masarx-lockup.svg");
assert.deepEqual(viewBox(markSvg, "mark"), [0, 0, 512, 512], "mark must retain the square icon contract");
assert.deepEqual(viewBox(lockupSvg, "lockup"), [0, 0, 1400, 320], "lockup must retain the horizontal aspect contract");
assert.ok(Buffer.byteLength(markSvg) / 1024 < 20, "mark exceeds the favicon.svg 20 KB budget");

const markArt = extractGroup(markSvg, "mark-art");
const lockupMarkArt = extractGroup(lockupSvg, "mark-art");
assert.equal(
  normalizeGroup(lockupMarkArt),
  normalizeGroup(markArt),
  "lockup mark geometry differs from masarx-mark.svg; update both masters together",
);

const wordmarkDefs = extractDefs(lockupSvg, "wordmark-defs");
const wordmarkGroup = extractGroup(lockupSvg, "wordmark").replace(/\s+transform="[^"]*"/, "");
const wordmarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1040" height="140" viewBox="0 0 1040 140">
  <title>Masar X wordmark</title>
${wordmarkDefs}
${wordmarkGroup}
</svg>
`;

const monoSvg = markSvg
  .replace(extractDefs(markSvg, "mark-defs"), "")
  .replace("<title>Masar X mark</title>", "<title>Masar X monochrome mark</title>")
  .replace(/fill="url\(#[^)]+\)"/g, 'fill="currentColor"')
  .replace(/fill="#[0-9a-fA-F]{6}"/g, 'fill="currentColor"')
  .replace(/\s+opacity="[^"]*"/g, "");
validateSvg(wordmarkSvg, "masarx-wordmark.svg");
validateSvg(monoSvg, "masarx-mark-mono.svg");
assert.ok(!monoSvg.includes("url(#"), "mono master still references a gradient");

const derivatives = new Map([
  [path.join(SRC, "masarx-mark-mono.svg"), monoSvg],
  [path.join(SRC, "masarx-wordmark.svg"), wordmarkSvg],
  [path.join(PUBLIC, "masarx-mark.svg"), markSvg],
  [path.join(PUBLIC, "logo_lockup.svg"), lockupSvg],
]);

function writeAtomic(filePath, contents) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(temp, contents);
  fs.renameSync(temp, filePath);
}

function digest(contents) {
  return createHash("sha256").update(contents).digest("hex");
}

function render(svg, width) {
  return new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
}

async function auditPixels() {
  const full = await sharp(render(markSvg, 512)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (const [x, y] of [[0, 0], [511, 0], [0, 511], [511, 511]]) {
    assert.equal(full.data[(y * 512 + x) * 4 + 3], 0, `mark corner ${x},${y} must be transparent`);
  }

  const small = await sharp(render(markSvg, 64))
    .resize(16, 16)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let opaque = 0;
  const families = { navy: 0, blue: 0, cyan: 0 };
  for (let i = 0; i < small.data.length; i += 4) {
    if (small.data[i + 3] < 128) continue;
    opaque += 1;
    const r = small.data[i];
    const g = small.data[i + 1];
    const b = small.data[i + 2];
    if (b < r * 1.05 || b < 80) continue;
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (g >= 145 && b >= 170 && r <= 120) families.cyan += 1;
    else if (luminance <= 85) families.navy += 1;
    else families.blue += 1;
  }
  const coverage = opaque / (16 * 16);
  assert.ok(coverage >= 0.18 && coverage <= 0.75, `16px alpha coverage out of range: ${coverage}`);
  const present = Object.entries(families).filter(([, count]) => count >= 3).map(([family]) => family);
  assert.ok(present.length >= 2, `16px probe retained fewer than two color families: ${present.join(", ")}`);
  console.log(`16px probe: coverage=${(coverage * 100).toFixed(1)}% ${JSON.stringify(families)}`);
}

await auditPixels();

if (!verifyOnly) {
  for (const [filePath, contents] of derivatives) writeAtomic(filePath, contents);
  fs.mkdirSync(WORK, { recursive: true });
  const previews = [
    ["mark-512.png", markSvg, 512],
    ["mark-32.png", markSvg, 32],
    ["mark-16.png", markSvg, 16],
    ["mark-mono-512.png", monoSvg, 512],
    ["wordmark.png", wordmarkSvg, 1040],
    ["lockup-1200.png", lockupSvg, 1200],
  ];
  for (const [name, svg, width] of previews) writeAtomic(path.join(WORK, name), render(svg, width));
}

console.log(`mark SHA-256:    ${digest(markSvg)}`);
console.log(`lockup SHA-256:  ${digest(lockupSvg)}`);
console.log(`mark viewBox:    0 0 512 512 (1:1)`);
console.log(`lockup viewBox:  0 0 1400 320 (4.375:1)`);
console.log(verifyOnly ? "master verification passed; no files written" : "SVG derivatives and sandbox verification renders written");
console.log("next: node apps/web/scripts/generate-icons.mjs");
