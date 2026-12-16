import { expect, test, type Page, type Request } from "@playwright/test";

import { seedAuthedSession } from "./helpers/auth";

/**
 * Spec 067 — ZANE unified sidebar (Gemini-style submenu in SideNav/MobileNav),
 * inline rename, <video> PiP guard, mobile floating logo button + compact
 * draggable ZANE avatar, and RTL anchoring.
 */

const USER_ID = "00000000-0000-4000-8000-00000000e610";
const DEPARTMENT_ID = "00000000-0000-4000-8000-00000000d3p7";
const CONV_1_ID = "00000000-0000-4000-8000-00000000c611";
const CONV_2_ID = "00000000-0000-4000-8000-00000000c612";
const ERROR_BOUNDARY = /Application error|Something went wrong|حدث خطأ|حدث شيء ما|عذراً/;

type MockConversation = {
  id: string;
  user_id: string;
  mode: string;
  title: string | null;
  created_at: string;
  updated_at: string;
};

async function setupUnifiedSidebarMocks(page: Page, baseURL?: string) {
  let conversations: MockConversation[] = [
    {
      id: CONV_1_ID,
      user_id: USER_ID,
      mode: "cs_assistant",
      title: "Algorithms Study Notes",
      created_at: "2026-11-28T10:00:00.000Z",
      updated_at: "2026-11-28T12:00:00.000Z",
    },
    {
      id: CONV_2_ID,
      user_id: USER_ID,
      mode: "cs_assistant",
      title: "Data Structures Recap",
      created_at: "2026-11-27T10:00:00.000Z",
      updated_at: "2026-11-27T12:00:00.000Z",
    },
  ];

  const messagesByConv: Record<string, Array<Record<string, unknown>>> = {
    [CONV_1_ID]: [
      {
        id: "00000000-0000-4000-8000-00000000m102",
        user_id: USER_ID,
        conversation_id: CONV_1_ID,
        role: "assistant",
        content: "ALGO-REPLY: Binary search runs in O(log n) time on sorted arrays.",
        mode: "cs_assistant",
        created_at: "2026-11-28T12:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-00000000m101",
        user_id: USER_ID,
        conversation_id: CONV_1_ID,
        role: "user",
        content: "ALGO-PROMPT: Explain binary search complexity.",
        mode: "cs_assistant",
        created_at: "2026-11-28T11:59:00.000Z",
      },
    ],
    [CONV_2_ID]: [
      {
        id: "00000000-0000-4000-8000-00000000m202",
        user_id: USER_ID,
        conversation_id: CONV_2_ID,
        role: "assistant",
        content: "DS-REPLY: Hash tables provide O(1) average lookup.",
        mode: "cs_assistant",
        created_at: "2026-11-27T12:00:00.000Z",
      },
      {
        id: "00000000-0000-4000-8000-00000000m201",
        user_id: USER_ID,
        conversation_id: CONV_2_ID,
        role: "user",
        content: "DS-PROMPT: Summarize hash table lookups.",
        mode: "cs_assistant",
        created_at: "2026-11-27T11:59:00.000Z",
      },
    ],
  };

  const patchRequests: Request[] = [];

  await page.route("**/rest/v1/**", (route) => route.fulfill({ json: [] }));

  await page.route("**/rest/v1/profiles*", (route) =>
    route.fulfill({
      json: {
        id: USER_ID,
        level: 3,
        semester: 1,
        department_id: DEPARTMENT_ID,
        show_extra_assets: false,
      },
    }),
  );

  await page.route("**/rest/v1/conversations*", async (route) => {
    const req = route.request();
    const method = req.method();
    const url = new URL(req.url());
    const idParam = url.searchParams.get("id") ?? "";
    const targetId = idParam.startsWith("eq.") ? idParam.slice(3) : null;

    if (method === "PATCH") {
      patchRequests.push(req);
      const body = req.postDataJSON() as { title?: string } | null;
      if (targetId && body?.title) {
        conversations = conversations.map((conv) =>
          conv.id === targetId ? { ...conv, title: body.title ?? conv.title } : conv,
        );
      }
      await route.fulfill({ status: 204, body: "" });
      return;
    }

    if (method === "DELETE") {
      if (targetId) {
        conversations = conversations.filter((conv) => conv.id !== targetId);
      }
      await route.fulfill({ status: 204, body: "" });
      return;
    }

    await route.fulfill({ json: conversations });
  });

  await page.route("**/rest/v1/ai_chat_messages*", (route) => {
    const url = new URL(route.request().url());
    const convParam = url.searchParams.get("conversation_id") ?? "";
    const convId = convParam.startsWith("eq.") ? convParam.slice(3) : CONV_1_ID;
    const rows = messagesByConv[convId] ?? [];
    route.fulfill({ json: rows });
  });

  await seedAuthedSession(page, { baseURL, userId: USER_ID });
  await page.addInitScript(() => {
    window.localStorage.setItem("zane_ai_last_mode", "cs_assistant");
    window.localStorage.removeItem("masarx_sidenav_expanded");
  });

  return { patchRequests };
}

test.describe("Spec 067 — ZANE unified sidebar (desktop)", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("unifies chat history under ZANE in SideNav, supports switch/rename/new-chat/collapse, and disables video PiP", async ({
    page,
    baseURL,
  }) => {
    const { patchRequests } = await setupUnifiedSidebarMocks(page, baseURL);

    await page.goto("/en/ai-assistant", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    await expect(page.getByText("ALGO-REPLY:").first()).toBeVisible({ timeout: 20_000 });

    // Legacy right-hand ConversationPanel must be completely gone.
    await expect(page.getByTestId("conversation-panel")).toHaveCount(0);

    // Floating ZANE status avatar + badge appear at top-center on desktop too.
    const desktopAvatar = page.getByTestId("zane-status-avatar");
    await expect(desktopAvatar).toBeVisible();
    await expect(desktopAvatar).toHaveAttribute("data-dock-state", "top-center");
    await expect(page.getByTestId("zane-status-badge")).toHaveText("ZANE");
    const activeVideos = desktopAvatar.locator("video");
    await expect(activeVideos).toHaveCount(2);
    expect(
      await activeVideos.evaluateAll((els) =>
        els.some((el) => el.getAttribute("src")?.includes("zane-typing-close.mp4")),
      ),
    ).toBe(true);

    const rail = page.getByRole("complementary");
    await expect(rail).toBeVisible();
    await expect(rail.getByTestId("zane-sidenav-status-dot")).toBeVisible();

    // Expand SideNav from collapsed icon rail.
    await rail.getByTestId("sidenav-logo-toggle").click();
    await expect
      .poll(async () => (await rail.boundingBox())?.width, { timeout: 5_000 })
      .toBe(240);

    const submenu = rail.getByTestId("zane-nav-submenu");
    await expect(submenu).toBeVisible();
    await expect(submenu.getByText("Algorithms Study Notes")).toBeVisible();
    await expect(submenu.getByText("Data Structures Recap")).toBeVisible();

    // Switch conversation from SideNav submenu.
    await submenu.getByRole("button", { name: "Data Structures Recap" }).click();
    await expect(page.getByText("DS-REPLY:").first()).toBeVisible({ timeout: 15_000 });

    // Open options menu and inline-rename "Algorithms Study Notes".
    const algoRow = submenu
      .locator("li")
      .filter({ hasText: "Algorithms Study Notes" });
    await algoRow
      .getByRole("button", { name: "Conversation options" })
      .click();
    await submenu.getByRole("menuitem", { name: "Rename" }).click();

    const renameInput = submenu.getByLabel("Conversation title…");
    await expect(renameInput).toBeVisible();
    await renameInput.fill("Updated Algo Notes");
    await renameInput.press("Enter");

    await expect
      .poll(() => patchRequests.length, { timeout: 10_000 })
      .toBe(1);
    await expect(
      submenu.getByTestId("zane-submenu-list").getByText("Updated Algo Notes"),
    ).toBeVisible();

    // Start a fresh conversation -> hero videos have disablePictureInPicture.
    await submenu.getByRole("button", { name: "New chat" }).click();
    const videos = page.locator("main video");
    await expect(videos).toHaveCount(2, { timeout: 15_000 });
    const pipDisabled = await videos.evaluateAll((els) =>
      els.every((el) => (el as HTMLVideoElement).disablePictureInPicture === true),
    );
    expect(pipDisabled).toBe(true);

    // Explicit collapse button collapses rail back to 64px and hides submenu.
    await rail.getByRole("button", { name: "Collapse sidebar" }).click();
    await expect
      .poll(async () => (await rail.boundingBox())?.width, { timeout: 5_000 })
      .toBe(64);
    await expect(submenu).toBeHidden();
  });
});

test.describe("Spec 067 — ZANE mobile floating logo & compact draggable avatar", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("replaces top bar with floating logo button on /ai-assistant, keeps top bar on /en, and renders compact 48px draggable avatar", async ({
    page,
    baseURL,
  }) => {
    await setupUnifiedSidebarMocks(page, baseURL);

    await page.goto("/en/ai-assistant", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    await expect(page.getByText("ALGO-REPLY:").first()).toBeVisible({ timeout: 20_000 });

    const floatingBtn = page.getByTestId("mobile-floating-logo-btn");
    await expect(floatingBtn).toBeVisible();
    await expect(page.getByRole("banner")).toHaveCount(0);

    const avatar = page.getByTestId("zane-status-avatar");
    await expect(avatar).toBeVisible();
    await expect(avatar).toHaveAttribute("data-dock-state", "top-center");
    await expect(page.getByTestId("zane-status-badge")).toHaveText("ZANE");
    const avatarBox = await avatar.boundingBox();
    expect(avatarBox?.width).toBeCloseTo(48, 1);
    expect(avatarBox?.height).toBeCloseTo(48, 1);

    // Open mobile drawer from floating logo button, verify ZANE submenu, switch chat & close.
    await floatingBtn.click();
    const drawer = page.locator("#mobile-nav-drawer");
    await expect(drawer).toBeVisible();
    const drawerSubmenu = drawer.getByTestId("zane-nav-submenu");
    await expect(drawerSubmenu).toBeVisible();

    await drawerSubmenu
      .getByRole("button", { name: "Data Structures Recap" })
      .click();
    await expect(drawer).toBeHidden({ timeout: 10_000 });
    await expect(page.getByText("DS-REPLY:").first()).toBeVisible({ timeout: 15_000 });

    // Non-assistant routes keep the regular top banner.
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("banner")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("mobile-floating-logo-btn")).toHaveCount(0);
  });
});

test.describe("Spec 067 — RTL layout (/ar/ai-assistant)", () => {
  test("desktop rail anchors to right edge with submenu", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await setupUnifiedSidebarMocks(page, baseURL);

    await page.goto("/ar/ai-assistant", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    await expect(page.getByText("ALGO-REPLY:").first()).toBeVisible({ timeout: 20_000 });

    const rail = page.getByRole("complementary");
    await expect(rail).toBeVisible();
    await rail.getByTestId("sidenav-logo-toggle").click();
    await expect
      .poll(async () => (await rail.boundingBox())?.width, { timeout: 5_000 })
      .toBe(240);

    const box = await rail.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(1280 - box!.width - 2);
    await expect(rail.getByTestId("zane-nav-submenu")).toBeVisible();
  });

  test("mobile floating logo anchors to inline-start (right edge in /ar)", async ({
    page,
    baseURL,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await setupUnifiedSidebarMocks(page, baseURL);

    await page.goto("/ar/ai-assistant", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).not.toContainText(ERROR_BOUNDARY);
    await expect(page.getByText("ALGO-REPLY:").first()).toBeVisible({ timeout: 20_000 });

    const floatingBtn = page.getByTestId("mobile-floating-logo-btn");
    await expect(floatingBtn).toBeVisible();
    await expect(page.getByRole("banner")).toHaveCount(0);

    const btnBox = await floatingBtn.boundingBox();
    expect(btnBox).not.toBeNull();
    expect(btnBox!.x).toBeGreaterThan(300);
  });
});
