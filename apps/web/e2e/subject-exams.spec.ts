import { expect, test } from "@playwright/test";

/**
 * Spec 068 (#437) — exams surface on subject + lecture pages (guest).
 *
 * The subject/lecture pages flow through the REAL backend (seeded subject
 * `برمجة 1`, lecture-detail.spec precedent) — only the quizzes queries are
 * route-mocked so the exam linkage assertions are deterministic:
 *  - dashboard query (quiz_questions(count) embed): subject-level exams,
 *    INCLUDING the lecture-less midterm (issue #437's core ask);
 *  - lecture-panel or() query for lec-programming-1: only the lecture-linked
 *    exam; every other lecture's panel falls through to the generic or() mock
 *    returning [] → the no-exams empty state.
 *
 * Start buttons must deep-link the SAME /quiz-play/[quizId] flow the global
 * exams page uses (they were a silent no-op before spec 068).
 *
 * Local dev compile cost: 120s timeout (quiz-finish precedent).
 */

test.setTimeout(120_000);

const ERROR_BOUNDARY = /Application error|Something went wrong|حدث شيء ما|عذراً/;
const SUBJECT_ID = "36ef6371-6b8c-487a-8408-e3084e34bad8"; // seeded `برمجة 1`
const SUBJECT_SLUG = "برمجة-1";

const EXAM_LINKED = {
  id: "exam-linked-1",
  title: "اختبار المحاضرة — مقدمة في البرمجة",
  subject: "برمجة 1",
  subject_id: SUBJECT_ID,
  lecture_id: null,
  lecture_key: "lec-programming-1",
  status: "approved",
  created_at: "2026-12-01T00:00:00.000Z",
  quiz_questions: [{ count: 3 }],
};
const EXAM_SUBJECT_LEVEL = {
  id: "exam-subject-1",
  title: "اختبار المادة — ميدتيرم",
  subject: "برمجة 1",
  subject_id: SUBJECT_ID,
  lecture_id: null,
  lecture_key: null,
  status: "approved",
  created_at: "2026-12-02T00:00:00.000Z",
  quiz_questions: [{ count: 5 }],
};

async function mockExamQueries(page: import("@playwright/test").Page) {
  // LIFO: generic lecture-panel fallback FIRST, specific handlers after.
  await page.route("**/rest/v1/quizzes*or=*", (route) =>
    route.fulfill({ json: [] }),
  );
  await page.route("**/rest/v1/quizzes*lecture_key.eq.lec-programming-1*", (route) =>
    route.fulfill({ json: [EXAM_LINKED] }),
  );
  // Dashboard section query (carries the quiz_questions(count) embed).
  await page.route("**/rest/v1/quizzes*quiz_questions*", (route) =>
    route.fulfill({ json: [EXAM_SUBJECT_LEVEL, EXAM_LINKED] }),
  );
}

test.describe("subject exams (spec 068, guest)", () => {
  test("ar: the subject dashboard lists subject-level exams and starts them", async ({
    page,
  }) => {
    await mockExamQueries(page);
    await page.goto(`/ar/subjects/${SUBJECT_SLUG}`, {
      waitUntil: "domcontentloaded",
    });
    // The dashboard is server-rendered now, so the app can hydrate (and fire
    // its first client query) BEFORE domcontentloaded resolves — waiting for
    // that request afterwards races. The content assertion below is the wait.

    const examsHeading = page.getByRole("heading", {
      level: 2,
      name: "الاختبارات",
    });
    await expect(examsHeading).toBeVisible({ timeout: 20_000 });
    // Lecture-less subject-level exams belong on the subject page (#437).
    await expect(page.getByText("اختبار المادة — ميدتيرم")).toBeVisible();
    await expect(page.getByText("اختبار المحاضرة — مقدمة في البرمجة")).toBeVisible();

    await page.getByRole("button", { name: "بدء التحدي" }).first().click();
    await expect(page).toHaveURL(new RegExp(`/ar/quiz-play/exam-subject-1`));
    await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
  });

  test("en: the subject dashboard lists exams under an Exams heading", async ({
    page,
  }) => {
    await mockExamQueries(page);
    await page.goto(`/en/subjects/${SUBJECT_SLUG}`, {
      waitUntil: "domcontentloaded",
    });
    // The dashboard is server-rendered now, so the app can hydrate (and fire
    // its first client query) BEFORE domcontentloaded resolves — waiting for
    // that request afterwards races. The content assertion below is the wait.

    await expect(
      page.getByRole("heading", { level: 2, name: "Exams" }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("اختبار المادة — ميدتيرم")).toBeVisible();
    await expect(page.getByText("5 Questions")).toBeVisible();
  });

  test("ar: a lecture with a linked exam lists it and hides subject-level ones", async ({
    page,
  }) => {
    await mockExamQueries(page);
    await page.goto(`/ar/subjects/${SUBJECT_SLUG}/lectures/lec-programming-1`, {
      waitUntil: "domcontentloaded",
    });
    // The dashboard is server-rendered now, so the app can hydrate (and fire
    // its first client query) BEFORE domcontentloaded resolves — waiting for
    // that request afterwards races. The content assertion below is the wait.

    await expect(
      page.getByText("اختبار المحاضرة — مقدمة في البرمجة"),
    ).toBeVisible({ timeout: 20_000 });
    // The lecture-less midterm must NOT leak into the lecture panel.
    await expect(page.getByText("اختبار المادة — ميدتيرم")).toHaveCount(0);
  });

  test("ar: a lecture without linked exams keeps the no-exams empty state", async ({
    page,
  }) => {
    await mockExamQueries(page);
    await page.goto(`/ar/subjects/${SUBJECT_SLUG}/lectures/lec-programming-2`, {
      waitUntil: "domcontentloaded",
    });
    // The dashboard is server-rendered now, so the app can hydrate (and fire
    // its first client query) BEFORE domcontentloaded resolves — waiting for
    // that request afterwards races. The content assertion below is the wait.

    // Scope to main: during Next.js streaming SSR, React 19 keeps the
    // un-swapped <div hidden id="S:0"> payload in <body> for up to ~300ms
    // while hydrating <main>, which trips strict mode on page.getByText().
    await expect(
      page.getByRole("main").getByText("لا توجد اختبارات لهذه المحاضرة حالياً."),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("اختبار المادة — ميدتيرم")).toHaveCount(0);
  });
});