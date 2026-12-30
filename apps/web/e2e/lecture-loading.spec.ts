import { expect, test } from "@playwright/test";
import { seedAuthedSession } from "./helpers/auth";

/**
 * Issue #542 — a lecture with explanation content must never paint the
 * "No explanation content available" empty state while its content is loading.
 *
 * Deterministic route mocks with a deliberate delay so the initial paint is
 * observable; guest and signed-in, desktop and mobile, ar and en.
 */

test.setTimeout(120_000);

const SUBJECT_SLUG = "برمجة-1";
const LECTURE_WITH_CONTENT = "lec-programming-1";
const LECTURE_WITHOUT_CONTENT = "lec-programming-2";

const COPY = {
  en: {
    loading: "Loading explanation content...",
    empty: "No explanation content available for this lecture yet.",
    viewContent: "View Content",
    videoTitle: "Partial fractions — lesson 1",
  },
  ar: {
    loading: "جارٍ تحميل الشرح...",
    empty: "لا يوجد محتوى شرح لهذه المحاضرة حالياً.",
    viewContent: "عرض المحتوى",
    videoTitle: "الكسور الجزئية — الدرس الأول",
  },
} as const;

const SUBJECT_ROW = {
  id: "sub-542",
  name: "برمجة 1",
  name_en: "Programming 1",
  professor: null,
  professor_ar: null,
  professor_gender: "male",
  description: "",
  description_ar: null,
  schedule: "",
  location: "",
};

const LECTURES = [
  {
    id: "lec-542-1",
    subject: "برمجة 1",
    lecture_key: LECTURE_WITH_CONTENT,
    lecture_label: "مقدمة في البرمجة",
    order_index: 1,
  },
  {
    id: "lec-542-2",
    subject: "برمجة 1",
    lecture_key: LECTURE_WITHOUT_CONTENT,
    lecture_label: "الكسور الجزئية",
    order_index: 2,
  },
];

async function mockContent(
  page: import("@playwright/test").Page,
  opts: {
    locale: "en" | "ar";
    authed: boolean;
    hasVideo: boolean;
    delayMs?: number;
  },
) {
  const delay = opts.delayMs ?? 1000;
  const fulfillAfterDelay = async (
    route: import("@playwright/test").Route,
    body: unknown,
  ) => {
    await new Promise((resolve) => setTimeout(resolve, delay));
    await route.fulfill({ json: body });
  };

  if (!opts.authed) {
    await page.route("**/auth/v1/user", (route) =>
      route.fulfill({ json: { id: null } }),
    );
    await page.route("**/auth/v1/token*", (route) =>
      route.fulfill({ json: { error: "no_session" } }),
    );
  }

  // Browser-side subject payload: needed when the seeded session cookie makes
  // the server render unable to call the real backend with a mock JWT.
  await page.route("**/rest/v1/subjects*", (route) =>
    route.fulfill({
      json: route
        .request()
        .headers()["accept"]?.includes("vnd.pgrst.object+json")
        ? SUBJECT_ROW
        : [SUBJECT_ROW],
    }),
  );
  await page.route("**/rest/v1/subject_lectures*", (route) =>
    route.fulfill({ json: LECTURES }),
  );
  await page.route("**/rest/v1/user_progress*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/rest/v1/summaries*", (route) =>
    fulfillAfterDelay(route, []),
  );
  await page.route("**/rest/v1/files*", (route) => fulfillAfterDelay(route, []));
  await page.route("**/rest/v1/quizzes*", (route) =>
    fulfillAfterDelay(route, []),
  );
  await page.route("**/rest/v1/videos*", (route) =>
    fulfillAfterDelay(
      route,
      opts.hasVideo
        ? [
            {
              id: "video-542",
              title: COPY[opts.locale].videoTitle,
              subject: "برمجة 1",
              url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              language: null,
              created_at: "2026-12-01T00:00:00.000Z",
              lecture_id: null,
              lecture_key: LECTURE_WITH_CONTENT,
            },
          ]
        : [],
    ),
  );
}

for (const locale of ["en", "ar"] as const) {
  for (const authed of [false, true]) {
    test(`${locale} ${authed ? "signed-in" : "guest"} desktop: loading state precedes the video, never claims no explanation`, async ({
      page,
    }) => {
      if (authed) {
        await seedAuthedSession(page, { userId: "e2e-user-542" });
      }
      await mockContent(page, { locale, authed, hasVideo: true });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(
        `/${locale}/subjects/${SUBJECT_SLUG}/lectures/${LECTURE_WITH_CONTENT}`,
        { waitUntil: "domcontentloaded" },
      );

      const copy = COPY[locale];
      const main = page.getByRole("main");
      // First paint: loading copy visible, honest empty copy absent.
      // Scope to main: during Next.js streaming SSR, React 19 keeps the
      // un-swapped <div hidden id="S:0"> payload in <body> for up to ~300ms
      // while hydrating <main>, which trips strict mode on page.getByText().
      await expect(main.getByText(copy.loading)).toBeVisible({
        timeout: 20_000,
      });
      await expect(page.getByText(copy.empty)).toHaveCount(0);

      // Once content resolves, the lesson card and its View Content action appear.
      await expect(page.getByText(copy.videoTitle)).toBeVisible();
      await expect(page.getByText(copy.empty)).toHaveCount(0);
      await page.getByRole("button", { name: copy.viewContent }).click();
      await expect(page.locator("iframe")).toBeVisible();
    });
  }
}

test("en guest mobile: loading state precedes the video, never claims no explanation", async ({
  page,
}) => {
  await mockContent(page, { locale: "en", authed: false, hasVideo: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `/en/subjects/${SUBJECT_SLUG}/lectures/${LECTURE_WITH_CONTENT}`,
    { waitUntil: "domcontentloaded" },
  );

  const main = page.getByRole("main");
  await expect(main.getByText(COPY.en.loading)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(COPY.en.empty)).toHaveCount(0);
  await expect(page.getByText(COPY.en.videoTitle)).toBeVisible();
  await expect(page.getByText(COPY.en.empty)).toHaveCount(0);
});

test("en guest desktop: a lecture with genuinely no explanation shows the honest empty state", async ({
  page,
}) => {
  await mockContent(page, { locale: "en", authed: false, hasVideo: false });
  await page.goto(
    `/en/subjects/${SUBJECT_SLUG}/lectures/${LECTURE_WITHOUT_CONTENT}`,
    { waitUntil: "domcontentloaded" },
  );

  const main = page.getByRole("main");
  await expect(main.getByText(COPY.en.loading)).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText(COPY.en.empty)).toHaveCount(0);
  await expect(page.getByText(COPY.en.empty)).toBeVisible();
  await expect(page.getByText(COPY.en.loading)).toHaveCount(0);
});
