import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Drift guard for the #430 RTL sweep (hardened port of the Model-A draft).
 *
 * The Arabic-first UI must use logical CSS properties so the layout mirrors
 * under <html dir="rtl">. This test fails when:
 *  - a physical margin/padding utility (ml-/mr-/pl-/pr-), physical text
 *    alignment (text-left/text-right) or physical border side (border-l/border-r)
 *    appears anywhere in apps/web/src — INCLUDING variant-prefixed forms
 *    (hover:ml-2, sm:text-right, md:border-l), which the naive word-boundary
 *    regex used to miss;
 *  - a directional Arrow/Chevron icon carries a className without a
 *    direction-scoped flip (rtl:rotate-180 or ltr:rotate-180) — locale/isRTL
 *    ternaries are NOT accepted.
 *
 * Deliberate exceptions are explicit and closed (no heuristics):
 *  - PHYSICAL_ALLOWLIST: the exact five physical tokens kept by the sweep.
 *    Each is a margin sitting on the anchored side of a physically-anchored
 *    absolute element, where a logical value would shift geometry instead of
 *    mirroring it (the ZaneStatusAvatar centering offset and the decorative
 *    blur bleeds);
 *  - ICON_ALLOWLIST: empty. The last entry (the non-academic/[subject] back
 *    arrow) was retired with the hardcoded dir="rtl" subtree it relied on;
 *    that page now inherits the locale's direction and the arrow carries an
 *    ltr:rotate-180 flip of its own.
 */

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "__tests__") continue; // tests legitimately spell out physical classes
      walk(full, out);
    } else if ((entry.endsWith(".tsx") || entry.endsWith(".ts")) && !entry.endsWith(".d.ts")) {
      out.push(full);
    }
  }
  return out;
}

// rtl:/ltr:-scoped utilities are direction-aware by construction — strip them
// before scanning for physical utilities.
const DIRECTION_SCOPED = /\b(?:rtl|ltr):[^\s"'`]+/g;

const PHYSICAL_MARGIN = /(?<![\w-])-?(?:ml|mr|pl|pr)-[\w.[\]#%/]+/g;
const PHYSICAL_TEXT = /(?<![\w-])text-(?:left|right)\b/g;
const PHYSICAL_BORDER = /(?<![\w-])border-(?:l|r)\b/g;
const PHYSICAL_PATTERNS = [PHYSICAL_MARGIN, PHYSICAL_TEXT, PHYSICAL_BORDER];

const PHYSICAL_ALLOWLIST: Record<string, string[]> = {
  "components/ai/ZaneStatusAvatar.tsx": [
    // absolute top-3 left-1/2 -ml-6 — centering offset for the draggable
    // avatar handle; with left fixed, margin-left alone positions the box,
    // so -ms-6 would off-center it under RTL.
    "-ml-6",
  ],
  "components/profile/ProfileHeader.tsx": [
    // absolute top-0 right-0 … -mr-32 / bottom-0 left-0 … -ml-24 — decorative
    // blur bleeds; converting shifts the bleed instead of mirroring it.
    "-mr-32",
    "-ml-24",
  ],
  "components/HomeClient.tsx": [
    // absolute top-0 right-0 … -mr-24 — decorative blur bleed.
    "-mr-24",
  ],
  "app/[locale]/summaries/[summaryId]/SummaryDetailClient.tsx": [
    // absolute top-0 right-0 … -mr-32 — decorative blur bleed.
    "-mr-32",
  ],
};

const DIRECTIONAL_ICON =
  /<(ArrowRight|ArrowLeft|ChevronRight|ChevronLeft)\b([\s\S]*?)\/>/g;

const ICON_ALLOWLIST: Record<string, string> = {};

describe("RTL logical-class drift guard (#430)", () => {
  const files = walk(SRC);

  it("scans the web app source", () => {
    expect(files.length).toBeGreaterThan(100);
  });

  it("keeps spacing/alignment/border utilities logical", () => {
    const offenders: string[] = [];

    for (const file of files) {
      const rel = relative(SRC, file).split("\\").join("/");
      const lines = readFileSync(file, "utf8").split("\n");
      lines.forEach((raw, i) => {
        const line = raw.replace(DIRECTION_SCOPED, "");
        for (const pattern of PHYSICAL_PATTERNS) {
          pattern.lastIndex = 0;
          let m: RegExpExecArray | null;
          while ((m = pattern.exec(line))) {
            const token = m[0];
            if (!PHYSICAL_ALLOWLIST[rel]?.includes(token)) {
              offenders.push(`${rel}:${i + 1}  ${token}`);
            }
          }
        }
      });
    }

    expect(offenders).toEqual([]);
  });

  it("flips directional icons with a direction-scoped rotation", () => {
    const unflipped: string[] = [];

    for (const file of files) {
      const rel = relative(SRC, file).split("\\").join("/");
      const src = readFileSync(file, "utf8");
      DIRECTIONAL_ICON.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = DIRECTIONAL_ICON.exec(src))) {
        const attrs = m[2];
        if (!attrs.includes("className")) continue; // unstyled decorative icon
        if (/(rtl|ltr):rotate-180/.test(attrs)) continue;
        // A direction-scoped hide is the other valid treatment: the icon
        // is removed in that direction instead of being flipped (#568).
        if (/(rtl|ltr):hidden/.test(attrs)) continue;
        if (ICON_ALLOWLIST[rel] !== undefined) continue;
        const line = src.slice(0, m.index).split("\n").length;
        unflipped.push(`${rel}:${line}  <${m[1]}>`);
      }
    }

    expect(unflipped).toEqual([]);
  });
});
