import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { setMockIntlLocale, nextIntlMockFactory } from "@/test/mocks/next-intl";

// /non-academic/[subject] used to hardcode dir="rtl" on its root, which pinned
// the whole subtree to right-to-left and made the en locale render backwards.
// The document direction now comes from the root layout (<html dir>), so this
// subtree must not carry a direction of its own, and the back arrow has to
// flip itself instead of leaning on a hardcoded RTL ancestor.
const { routerPush } = vi.hoisted(() => ({ routerPush: vi.fn() }));

vi.mock("next-intl", () => nextIntlMockFactory());

vi.mock("next/navigation", () => ({
  useParams: () => ({ subject: "freelancing" }),
  useRouter: () => ({ push: routerPush }),
}));

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({ maybeSingle: async () => ({ data: null }) }),
        }),
      }),
    }),
  }),
}));

import NonAcademicSubjectPage from "../page";

beforeEach(() => {
  routerPush.mockReset();
});

async function renderPage(locale: string) {
  setMockIntlLocale(locale);
  const view = render(<NonAcademicSubjectPage />);
  await waitFor(() => expect(screen.getByRole("button")).toBeInTheDocument());
  return view;
}

describe("non-academic subject page direction", () => {
  it.each(["ar", "en"])(
    "pins no direction of its own in the %s locale",
    async (locale) => {
      const { container } = await renderPage(locale);

      expect(container.querySelector("[dir]")).toBeNull();
    },
  );

  it("flips the back arrow with a direction-scoped rotation", async () => {
    await renderPage("en");

    const icon = screen.getByRole("button").querySelector("svg");

    expect(icon?.getAttribute("class")).toContain("ltr:rotate-180");
  });

  it("nudges the back arrow in the direction the arrow points", async () => {
    await renderPage("ar");

    const icon = screen.getByRole("button").querySelector("svg");
    const className = icon?.getAttribute("class") ?? "";

    expect(className).toContain("group-hover:-translate-x-1");
    expect(className).toContain("rtl:group-hover:translate-x-1");
  });
});
