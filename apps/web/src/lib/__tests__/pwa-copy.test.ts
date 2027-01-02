import { describe, expect, it } from "vitest";
import arPwa from "masarx-shared/messages/ar/pwa.json";
import enPwa from "masarx-shared/messages/en/pwa.json";

// Issue #569: the PWA install card names the device so it is distinct from the
// Windows .exe download strip. Both locales must carry the new copy (I3).
describe("pwa install card copy (issue #569)", () => {
  it("names the phone in ar and en", () => {
    expect(arPwa.title).toBe("ثبّت مسار إكس على هاتفك");
    expect(enPwa.title).toBe("Install Masar-X on your phone");
  });

  it("keeps ar/en pwa keys complete and non-empty", () => {
    expect(Object.keys(arPwa).sort()).toEqual(Object.keys(enPwa).sort());
    for (const value of Object.values({ ...arPwa, ...enPwa })) {
      expect(typeof value).toBe("string");
      expect(value.length).toBeGreaterThan(0);
    }
  });
});
