# Spec 067 — Tasks

## Phase 1: Foundation & Context Bridge (`@core-bridge`)

- [x] T001 Bootstrap worktree `feat/061-zane-unified-sidebar` from `origin/main` and install dependencies
- [x] T002 Author `specs/067-zane-unified-sidebar/spec.md` and `tasks.md`
- [x] T003 Suppress native `<video>` PiP / media overlays in `ZaneAvatar.tsx` and update `ZaneAvatar.test.tsx`
- [x] T004 Add 9 bilingual i18n keys to `packages/shared/src/messages/{en,ar}/aiAssistant.json`
- [x] T005 Add `renameConversationById` in `apps/web/src/hooks/ai-chat/conversations.ts`
- [x] T006 Expose `renameConversation` in `apps/web/src/hooks/useAiChat.ts`
- [x] T007 Add `renameLocal` and `removeLocal` helpers in `apps/web/src/hooks/useConversations.ts`
- [x] T008 Create `apps/web/src/contexts/ZaneSidebarContext.tsx` (zero `@/lib/supabase` imports, ref-backed stable callbacks)
- [x] T009 Add/update unit tests (`useAiChat.test.tsx`, `useConversations.test.tsx`, `ZaneSidebarContext.test.tsx`) and verify targeted web tests + `pnpm --filter masarx-shared test`

## Phase 2: Desktop Unified Sidebar (`@sidebar-ui`)

- [x] T010 Mount `ZaneSidebarProvider` in `Layout.tsx` around `AppNav` and `<main>`
- [x] T011 Register `/ai-assistant` state and callbacks via `useRegisterZaneSidebar` in `ai-assistant/page.tsx` and remove standalone end-side `ConversationPanel`
- [x] T012 Render unified ZANE avatar header, toggleable conversation list, inline rename, and delete actions inside `SideNav.tsx`
- [x] T013 Add unit tests for desktop unified ZANE sidebar interactions

## Phase 3: Mobile Unified Drawer & Avatar UX (`@mobile-ui`)

- [x] T014 Integrate ZANE conversation history into `MobileNav.tsx` when `isAssistantActive` and remove duplicate `ConversationHistoryDrawer` / top-start floating toggle
- [x] T015 Add hide/show toggle for floating `ZaneStatusAvatar` on narrow viewports
- [x] T016 Add unit tests for mobile drawer ZANE section and avatar visibility toggle

## Phase 4: Verification & PR Gate

- [x] T017 Run full `pnpm typecheck`, `pnpm lint`, `pnpm test`, and hardcoded-Arabic grep check
