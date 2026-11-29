# Spec 067 — ZANE Unified Sidebar & Mobile UX

**Type:** feature (spec-first, I11)
**Branch:** `feat/061-zane-unified-sidebar`
**Depends on:** Spec 048 (`ZaneAvatar`), Spec 049 (server-backed `conversations`), Spec 051 (`ConversationPanel` / `ConversationHistoryDrawer`)

---

## 1. Context & Problem Statement

After Spec 051 landed, `/ai-assistant` introduced a dedicated end-side `ConversationPanel` on desktop (`≥lg`) and a separate `ConversationHistoryDrawer` on narrow viewports (`<lg`). Daily usage revealed four UX and visual regressions:

1. **Dual-sidebar chrome on desktop (`≥lg`)**: `/ai-assistant` displays both the app-wide start-side `SideNav` rail and a second end-side `ConversationPanel`, squeezing the chat viewport and splitting navigation across opposite edges of the screen.
2. **Duplicate drawers & cluttered top overlay on mobile (`<lg`)**: Mobile users have two drawers (`MobileNav` from the start edge and `ConversationHistoryDrawer` from the end edge) plus a floating top-start history button competing with the floating top-center `ZaneStatusAvatar`. Furthermore, there is no way on small screens to hide/show the floating ZANE avatar when reading long responses.
3. **No conversation rename**: Conversation titles are auto-derived from the first user prompt (`deriveConversationTitle`, capped at `CONVERSATION_TITLE_MAX = 60`) and cannot be edited afterwards.
4. **Browser Picture-in-Picture (PiP) overlay on `ZaneAvatar`**: Chromium and Firefox inject native PiP hover controls onto the `<video>` elements inside `ZaneAvatar`, visually covering the circular status avatar and intercepting pointer events.

Spec 067 consolidates ZANE's avatar home and conversation history into the existing app navigation shell (`SideNav` on desktop, `MobileNav` on mobile), adds persistent conversation renaming, lets mobile users toggle the floating ZANE avatar visibility, and suppresses native video PiP overlays.

---

## 2. Architecture & Design

### 2.1 `ZaneAvatar` PiP & Media-Overlay Suppression

**File:** `apps/web/src/components/ai/ZaneAvatar.tsx`

- Add `disablePictureInPicture`, `disableRemotePlayback`, `controlsList="nodownload noplaybackrate"`, and `pointer-events-none select-none` to both permanently-mounted `<video>` elements.
- Preserves the dual-video opacity crossfade, `useReducedMotion` pause, and `visibilitychange` pause invariants from Spec 048.

### 2.2 Conversation Rename Persistence & Optimistic Local Helpers

**Files:**
- `apps/web/src/hooks/ai-chat/conversations.ts`
- `apps/web/src/hooks/useAiChat.ts`
- `apps/web/src/hooks/useConversations.ts`

Contracts:
- `renameConversationById(supabase: SupabaseClient, userId: string, id: string, title: string): Promise<{ ok: boolean; title?: string }>`
  - Trims `title`; if empty, returns `{ ok: false }` with zero DB writes.
  - Clamps trimmed text to `CONVERSATION_TITLE_MAX` (60 chars, imported from `@/lib/chat-conversations`).
  - Issues `supabase.from("conversations").update({ title: clamped }).eq("user_id", userId).eq("id", id)`.
  - On Supabase error, logs via `logger.warn` and returns `{ ok: false }`.
  - On success, returns `{ ok: true, title: clamped }`.
  - Keeps `conversations.ts` free of `@/lib/supabase` imports (T-009 ESLint ratchet).
- `useAiChat` exposes `renameConversation(id: string, title: string): Promise<boolean>`:
  - Returns `false` immediately for guests (`!user?.id`).
  - Delegates to `renameConversationById(supabase, user.id, id, title)` and returns `result.ok`.
- `useConversations` exposes two local-state helpers alongside `loadMore` and `refresh`:
  - `renameLocal(id: string, title: string): void` — updates the matching conversation's `title` in state immediately without waiting for a network refetch.
  - `removeLocal(id: string): void` — removes the matching conversation from state immediately (and decrements `loadedCountRef`) so deletions feel instantaneous alongside `refresh()`.

### 2.3 `ZaneSidebarContext` Bridge

**File:** `apps/web/src/contexts/ZaneSidebarContext.tsx`

A lightweight React Context connecting `/ai-assistant` (`AiAssistantPage`) to the app-level navigation shell (`Layout` → `AppNav` → `SideNav` / `MobileNav`) without moving `useAiChat` or `useConversations` out of `/ai-assistant`.

- **Zero Supabase imports** (T-009 compliant) and **zero queries outside `/ai-assistant`**: when no page is registered, `isAssistantActive` is `false` and consumers render nothing ZANE-specific.
- **Exported types & API:**
  - `ZaneSidebarRegistration`:
    - State: `status: ZaneStatus`, `isSignedIn: boolean`, `conversations: Conversation[]`, `activeId: string | null`, `loading: boolean`, `hasMore: boolean`
    - Actions: `loadMore: () => void | Promise<void>`, `refresh: () => void | Promise<void>`, `onSwitch: (id: string) => void | Promise<void>`, `onDelete: (id: string) => void | Promise<void>`, `onRename: (id: string, title: string) => Promise<boolean>`, `onNewChat: () => void`
  - `ZaneSidebarContextValue`:
    - `isAssistantActive: boolean`
    - State fields (`status`, `isSignedIn`, `conversations`, `activeId`, `loading`, `hasMore`)
    - Ref-backed stable action callbacks (`loadMore`, `refresh`, `onSwitch`, `onDelete`, `onRename`, `onNewChat`) whose identities never change across registrations, preventing unnecessary re-renders of shell consumers.
  - `ZaneSidebarProvider`: wraps `Layout` children and `AppNav`.
  - `useZaneSidebar()`: returns `ZaneSidebarContextValue` (safe default snapshot when outside provider so isolated tests of `SideNav`/`MobileNav` never crash).
  - `useRegisterZaneSidebar(registration: ZaneSidebarRegistration)`: called by `AiAssistantPage` to sync live state/callbacks into the provider and clean up (`isAssistantActive: false`) on unmount.

### 2.4 Unified Desktop `SideNav` & Mobile `MobileNav` / `ZaneStatusAvatar`

- **Desktop (`≥lg`)**: `Layout` wraps `AppNav` and `<main>` inside `ZaneSidebarProvider`. When `isAssistantActive` is true, `SideNav` renders ZANE's status avatar section and expandable conversation list (with new chat, inline rename, and confirm-toast delete actions). `AiAssistantPage` registers its state via `useRegisterZaneSidebar` and removes the standalone end-side `ConversationPanel`.
- **Mobile (`<lg`)**: `MobileNav` renders the ZANE chat-history section when `isAssistantActive` is true, replacing the separate `ConversationHistoryDrawer` and top-start floating history button. `ZaneStatusAvatar` adds an accessible show/hide toggle so users can collapse or restore the floating avatar overlay on small viewports.

### 2.5 Bilingual i18n Keys (I3)

Added to both `packages/shared/src/messages/en/aiAssistant.json` and `packages/shared/src/messages/ar/aiAssistant.json` with 100% key parity:

| Key | English | Arabic |
|---|---|---|
| `renameConversation` | Rename | إعادة تسمية |
| `renamePlaceholder` | Conversation title… | عنوان المحادثة… |
| `renameSave` | Save | حفظ |
| `renameCancel` | Cancel | إلغاء |
| `conversationOptions` | Conversation options | خيارات المحادثة |
| `showZaneAvatar` | Show ZANE avatar | إظهار شخصية زين |
| `hideZaneAvatar` | Hide ZANE avatar | إخفاء شخصية زين |
| `toggleZaneChats` | Toggle ZANE chats | إظهار أو إخفاء محادثات زين |
| `renameFailed` | Could not rename conversation. | تعذّرت إعادة تسمية المحادثة. |

---

## 3. Behavior Preservation & Regression Strategy

- **Event-driven persistence (Spec 036/049/051)**: Mount, mode switch, auth transitions, and `startNewConversation` continue to perform zero DB/localStorage writes. `renameConversation` writes only on explicit user submission with a non-empty trimmed title.
- **Zero non-assistant overhead**: `ZaneSidebarContext` imports no Supabase client and runs no effects/fetches when `isAssistantActive === false`. Non-`/ai-assistant` routes behave identically to `main`.
- **Safe context fallback**: `useZaneSidebar()` returns a frozen inactive default when called outside `ZaneSidebarProvider`, keeping existing isolated unit tests for `SideNav`, `AppNav`, and `MobileNav` passing without mandatory provider wrappers.
- **Existing ZANE invariants**: `ZaneAvatar` dual-video crossfade, reduced-motion handling, `visibilitychange` pause, `useAiChat` lifecycle generation guards, and `useConversations` request generation guards remain unchanged.

---

## 4. Test Specification

1. **`ZaneAvatar.test.tsx`**:
   - Assert both `<video>` elements set `disablePictureInPicture`, `disableRemotePlayback`, `controlsList="nodownload noplaybackrate"`, and include `pointer-events-none` and `select-none`.
2. **`useAiChat.test.tsx`**:
   - `renameConversation`: trims and clamps to `CONVERSATION_TITLE_MAX` (60), issues `.from("conversations").update({ title }).eq("user_id", ...).eq("id", ...)` and returns `true`.
   - `renameConversation`: returns `false` without DB writes when title is empty/whitespace or user is a guest.
   - `renameConversation`: returns `false` and logs warning when Supabase returns an error.
3. **`useConversations.test.tsx`**:
   - `renameLocal(id, title)` updates the matching row's title immediately without issuing a query and leaves other rows intact.
   - `removeLocal(id)` removes the matching row immediately without issuing a query.
4. **`ZaneSidebarContext.test.tsx`**:
   - Default value outside provider has `isAssistantActive: false` and safe no-op callbacks.
   - `useRegisterZaneSidebar` activates context, updates reactive state, keeps action callback references stable across state updates, and resets to inactive on unmount.
5. **Shared i18n parity (`pnpm --filter masarx-shared test`)**:
   - Verifies 100% en ↔ ar key parity across all message namespaces including `aiAssistant`.
6. **Downstream UI tests (`SideNav`, `MobileNav`, `ZaneStatusAvatar`, `ai-assistant` integration)**:
   - Desktop unified sidebar renders ZANE section only when active, supports switch/rename/delete/new chat.
   - Mobile unified drawer hosts ZANE chats and closes on switch/new chat; `ZaneStatusAvatar` toggle hides/shows the floating avatar.

---

## 5. Atomic Execution Plan

| Step | Commit | Scope | Verification Gate |
|---|---|---|---|
| 1 | `docs(specs): add spec 067 for ZANE unified sidebar and mobile UX` | `specs/067-zane-unified-sidebar/{spec,tasks}.md` | Review against `10-spec-first.md` |
| 2 | `fix(ai): disable video picture-in-picture overlay on ZaneAvatar` | `ZaneAvatar.tsx` + `ZaneAvatar.test.tsx` | Targeted Vitest |
| 3 | `feat(ai): add conversation rename persistence and ZaneSidebarContext bridge` | `en/ar` i18n JSON, `conversations.ts`, `useAiChat.ts`, `useConversations.ts`, `ZaneSidebarContext.tsx` + unit tests | Targeted Vitest + `pnpm --filter masarx-shared test` |
| 4 | Desktop unified sidebar integration (`@sidebar-ui`) | `Layout.tsx`, `AppNav.tsx`, `SideNav.tsx`, `ai-assistant/page.tsx`, conversation menu/rename UI + tests | Vitest + typecheck + lint |
| 5 | Mobile unified drawer & avatar toggle (`@mobile-ui`) | `MobileNav.tsx`, `ZaneStatusAvatar.tsx`, `ChatContainer.tsx`, drawer cleanup + tests | Full `pnpm typecheck`, `pnpm lint`, `pnpm test` |
