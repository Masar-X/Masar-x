import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { ScheduleSetSchema } from '../index';

// The granular ScheduleSheetSchema is module-private since spec 041 #204 — the
// dead-export guard wants the `export` keyword off internal building blocks.
// Its semantics are still pinned here, through the exported envelope schema
// (ScheduleSetSchema) that composes it.
//
// That envelope guards a module-import-time parse site: the web app's
// schedules accessor parses 4 timetable JSONs — schema drift crashes the
// schedules page. The real-data block at the bottom pins the production
// contract.
//
// (The Drive manifest half of this file was removed with the `/materials` page
// in spec 070, together with `DriveManifestSchema`.)

const here = path.dirname(fileURLToPath(import.meta.url));
// __tests__ -> schemas -> types -> src -> shared -> packages -> repo root
const repoRoot = path.resolve(here, '../../../../../..');

describe('ScheduleSheetSchema / ScheduleSetSchema', () => {
  const sheet = {
    id: 'f1',
    docId: '1AbCdEfGhIjKlMnOp',
    tab: 'الفرقة الأولى',
    gid: '0',
    fetchedAt: '2026-01-01T00:00:00.000Z',
    sourceUrl: 'https://docs.google.com/spreadsheets/x',
    rowCount: 10,
    colCount: 6,
    rows: [
      ['subject/staff/room', ''],
      ['a', 'b'],
    ],
  };

  const setWith = (sheets: unknown[]) => ({ sheets });

  it('accepts a well-formed sheet', () => {
    expect(ScheduleSetSchema.safeParse(setWith([sheet])).success).toBe(true);
  });

  it('rejects a short docId (min 10)', () => {
    expect(
      ScheduleSetSchema.safeParse(setWith([{ ...sheet, docId: '123' }])).success,
    ).toBe(false);
  });

  it('rejects non-positive rowCount/colCount', () => {
    expect(
      ScheduleSetSchema.safeParse(setWith([{ ...sheet, rowCount: 0 }])).success,
    ).toBe(false);
    expect(
      ScheduleSetSchema.safeParse(setWith([{ ...sheet, colCount: -1 }])).success,
    ).toBe(false);
  });

  it('rejects a set with zero sheets (min 1)', () => {
    expect(ScheduleSetSchema.safeParse(setWith([])).success).toBe(false);
  });

  it('accepts a one-sheet set', () => {
    expect(ScheduleSetSchema.safeParse(setWith([sheet])).success).toBe(true);
  });
});

describe('REAL production data contract (spec 040)', () => {
  it('every timetable JSON satisfies ScheduleSheetSchema', () => {
    const schedulesDir = path.join(repoRoot, 'packages/shared/src/schedules/data');
    const files = fs
      .readdirSync(schedulesDir)
      .filter((f) => f.startsWith('timetable-') && f.endsWith('.json'));
    expect(files.length).toBeGreaterThanOrEqual(4);
    for (const file of files) {
      const sheet = JSON.parse(fs.readFileSync(path.join(schedulesDir, file), 'utf8'));
      const result = ScheduleSetSchema.safeParse({ sheets: [sheet] });
      if (!result.success) {
        const issues = result.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('\n');
        throw new Error(`${file} drifted from ScheduleSheetSchema:\n${issues}`);
      }
    }
  });
});
