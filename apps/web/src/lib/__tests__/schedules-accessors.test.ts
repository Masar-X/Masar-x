import { describe, expect, it } from 'vitest';

import { scheduleSet, scheduleSheets } from 'masarx-shared/schedules/all';

/**
 * The schedules accessor parses real build-time JSON assets at import
 * (validated by the shared Zod schema — an invalid set would throw at import
 * and fail collection). The tests pin the parsed shape.
 *
 * (The materials accessor half of this file was removed with the `/materials`
 * page in spec 070.)
 */
describe('schedules accessor (real assets, schema-validated at import)', () => {
  it('returns exactly the 4 year sheets', () => {
    expect(scheduleSheets).toHaveLength(4);
    expect(scheduleSet.sheets).toBe(scheduleSheets);
  });

  it('each sheet is a distinct cohort timetable with the gviz-extracted shape', () => {
    const ids = scheduleSheets.map((s) => s.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids.every((id) => id.startsWith('timetable-2026-27-f'))).toBe(true);

    for (const sheet of scheduleSheets) {
      expect(sheet.docId).toBeTruthy();
      expect(sheet.sourceUrl).toMatch(
        /^https:\/\/(docs\.google\.com\/spreadsheets|drive\.google\.com\/file\/)/,
      );
      expect(sheet.tab!.length).toBeGreaterThan(0);
      expect(sheet.rowCount).toBe(sheet.rows.length);
      expect(sheet.rows.length).toBeGreaterThan(0);
      for (const row of sheet.rows) {
        expect(Array.isArray(row)).toBe(true);
      }
    }
  });
});
