"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { useTranslations } from "next-intl";
import {
  Check,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "@/navigation";
import { useZaneSidebar } from "@/contexts/ZaneSidebarContext";
import { confirmToast } from "@/lib/confirmToast";
import { CONVERSATION_TITLE_MAX } from "@/lib/chat-conversations";
import type { Conversation } from "@/types/database";

export interface ZaneNavSubmenuProps {
  /** Called after selecting a chat, starting a new chat, or navigating to login (e.g. close MobileNav). */
  onAfterSelect?: () => void;
  className?: string;
}

/**
 * Gemini-style ZANE conversation submenu (spec 067).
 * Shared between expanded desktop `SideNav` and `MobileNav`.
 * Consumes live state & ref-backed actions from `ZaneSidebarContext`.
 */
export function ZaneNavSubmenu({
  onAfterSelect,
  className = "",
}: ZaneNavSubmenuProps) {
  const t = useTranslations("aiAssistant");
  const tCommon = useTranslations("common");
  const router = useRouter();

  const {
    conversations,
    activeId,
    loading,
    hasMore,
    isSignedIn,
    loadMore,
    refresh,
    onSwitch,
    onDelete,
    onRename,
    onNewChat,
  } = useZaneSidebar();

  const listRef = useRef<HTMLDivElement>(null);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const renameInputRef = useRef<HTMLInputElement>(null);

  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [savingRename, setSavingRename] = useState(false);

  // Close the options popover on outside pointerdown or Escape.
  useEffect(() => {
    if (!openMenuId) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuId(null);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenuId(null);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  // Auto-focus and select text when entering inline rename mode.
  useEffect(() => {
    if (!editingId) return;
    const input = renameInputRef.current;
    if (input) {
      input.focus();
      input.select();
    }
  }, [editingId]);

  const handleNewChat = useCallback(async () => {
    setOpenMenuId(null);
    setEditingId(null);
    onNewChat();
    onAfterSelect?.();
    await refresh();
  }, [onNewChat, onAfterSelect, refresh]);

  const handleSelectConversation = useCallback(
    async (id: string) => {
      setOpenMenuId(null);
      setEditingId(null);
      onAfterSelect?.();
      await onSwitch(id);
    },
    [onAfterSelect, onSwitch],
  );

  const handleStartRename = useCallback((conv: Conversation) => {
    setOpenMenuId(null);
    setEditingId(conv.id);
    setDraftTitle(conv.title ?? "");
  }, []);

  const handleCancelRename = useCallback(() => {
    setEditingId(null);
    setDraftTitle("");
  }, []);

  const handleCommitRename = useCallback(
    async (conv: Conversation) => {
      if (savingRename) return;
      const trimmed = draftTitle
        .trim()
        .slice(0, CONVERSATION_TITLE_MAX)
        .trimEnd();
      if (!trimmed) return;

      if (trimmed === (conv.title ?? "").trim()) {
        setEditingId(null);
        setDraftTitle("");
        return;
      }

      setSavingRename(true);
      try {
        const ok = await onRename(conv.id, trimmed);
        if (ok) {
          setEditingId(null);
          setDraftTitle("");
        } else {
          toast.error(t("renameFailed"));
        }
      } finally {
        setSavingRename(false);
      }
    },
    [draftTitle, onRename, savingRename, t],
  );

  const handleRenameKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>, conv: Conversation) => {
      if (event.key === "Enter") {
        event.preventDefault();
        void handleCommitRename(conv);
      } else if (event.key === "Escape") {
        event.preventDefault();
        handleCancelRename();
      }
    },
    [handleCancelRename, handleCommitRename],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      setOpenMenuId(null);
      const confirmed = await confirmToast(t("deleteConversationConfirm"), {
        confirmLabel: tCommon("confirm"),
        cancelLabel: tCommon("cancel"),
      });
      if (!confirmed) return;
      await onDelete(id);
    },
    [onDelete, t, tCommon],
  );

  const handleScroll = useCallback(() => {
    const el = listRef.current;
    if (!el || loading || !hasMore) return;
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 96) {
      void loadMore();
    }
  }, [hasMore, loadMore, loading]);

  const handleGuestLogin = useCallback(() => {
    onAfterSelect?.();
    router.push("/login");
  }, [onAfterSelect, router]);

  return (
    <div
      data-testid="zane-nav-submenu"
      className={`flex flex-col gap-1.5 ${className}`.trim()}
    >
      <button
        type="button"
        onClick={() => void handleNewChat()}
        className="flex w-full items-center gap-2 rounded-xl bg-cyan-500/10 px-2.5 py-2 text-start text-xs font-bold text-cyan-700 transition-colors hover:bg-cyan-500/15 dark:bg-cyan-400/10 dark:text-cyan-300 dark:hover:bg-cyan-400/20 focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b82f6]"
      >
        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="truncate">{t("newChat")}</span>
      </button>

      {!isSignedIn ? (
        <div
          data-testid="zane-submenu-guest"
          className="rounded-xl bg-slate-100/70 px-2.5 py-2.5 text-start dark:bg-slate-900/60"
        >
          <button
            type="button"
            onClick={handleGuestLogin}
            className="text-start text-xs font-medium text-slate-600 underline-offset-2 transition-colors hover:text-cyan-600 hover:underline dark:text-slate-400 dark:hover:text-cyan-400"
          >
            {t("signInToSeeHistory")}
          </button>
        </div>
      ) : loading && conversations.length === 0 ? (
        <div
          data-testid="zane-submenu-loading"
          aria-busy="true"
          className="flex flex-col gap-1.5 py-1"
        >
          {[0, 1, 2].map((idx) => (
            <div
              key={idx}
              className="h-8 w-full animate-pulse rounded-lg bg-slate-200/70 dark:bg-slate-800/60"
            />
          ))}
          <span className="sr-only">{t("loadingConversations")}</span>
        </div>
      ) : conversations.length === 0 ? (
        <p
          data-testid="zane-submenu-empty"
          className="px-2 py-2 text-start text-xs text-slate-500 dark:text-slate-400"
        >
          {t("noConversations")}
        </p>
      ) : (
        <div
          ref={listRef}
          onScroll={handleScroll}
          data-testid="zane-submenu-list"
          className="max-h-56 overflow-y-auto pe-0.5 custom-scrollbar"
        >
          <ul className="flex flex-col gap-0.5">
            {conversations.map((conv, index) => {
              const isActive = conv.id === activeId;
              const isEditing = editingId === conv.id;
              const isMenuOpen = openMenuId === conv.id;
              const flipMenuUp =
                index > 0 && index === conversations.length - 1;

              return (
                <li key={conv.id} className="relative">
                  {isEditing ? (
                    <div className="flex items-center gap-1 rounded-lg bg-slate-100 px-1.5 py-1 ring-1 ring-cyan-500/40 dark:bg-slate-900 dark:ring-cyan-400/40">
                      <input
                        ref={renameInputRef}
                        type="text"
                        value={draftTitle}
                        maxLength={CONVERSATION_TITLE_MAX}
                        onChange={(e) => setDraftTitle(e.target.value)}
                        onKeyDown={(e) => handleRenameKeyDown(e, conv)}
                        placeholder={t("renamePlaceholder")}
                        aria-label={t("renamePlaceholder")}
                        disabled={savingRename}
                        dir="auto"
                        className="min-w-0 flex-1 bg-transparent px-1 py-0.5 text-start text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:outline-hidden dark:text-slate-100 dark:placeholder:text-slate-500"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCommitRename(conv)}
                        disabled={savingRename || !draftTitle.trim()}
                        aria-label={t("renameSave")}
                        title={t("renameSave")}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-emerald-600 transition-colors hover:bg-emerald-500/15 disabled:opacity-40 dark:text-emerald-400"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelRename}
                        disabled={savingRename}
                        aria-label={t("renameCancel")}
                        title={t("renameCancel")}
                        className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/80 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div
                      ref={isMenuOpen ? menuContainerRef : undefined}
                      className={`group relative flex w-full items-center gap-1 rounded-lg ps-2 pe-1 py-1.5 transition-colors ${
                        isActive
                          ? "bg-brand-blue/10 text-brand-blue dark:bg-cyan-400/10 dark:text-cyan-300"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/5 dark:hover:text-white"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void handleSelectConversation(conv.id)}
                        aria-current={isActive ? "true" : undefined}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-start focus:outline-hidden focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#3b82f6] rounded-md"
                      >
                        <MessageSquare
                          className="h-3.5 w-3.5 shrink-0 opacity-60"
                          aria-hidden="true"
                        />
                        <span
                          className="min-w-0 flex-1 truncate text-xs font-semibold"
                          dir="auto"
                        >
                          {conv.title || t("noTitle")}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenuId((prev) =>
                            prev === conv.id ? null : conv.id,
                          )
                        }
                        aria-label={t("conversationOptions")}
                        title={t("conversationOptions")}
                        aria-haspopup="menu"
                        aria-expanded={isMenuOpen}
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-slate-400 transition-opacity hover:bg-slate-200/70 hover:text-slate-700 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-200 focus-visible:opacity-100 ${
                          isMenuOpen || isActive
                            ? "opacity-100"
                            : "opacity-70 sm:opacity-0 sm:group-hover:opacity-100"
                        }`}
                      >
                        <MoreHorizontal
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                      </button>

                      {isMenuOpen && (
                        <div
                          role="menu"
                          aria-label={t("conversationOptions")}
                          className={`absolute end-1 z-30 min-w-[8.5rem] rounded-xl border border-slate-200/90 bg-white p-1 shadow-lg dark:border-slate-700/80 dark:bg-slate-900 ${
                            flipMenuUp ? "bottom-full mb-1" : "top-full mt-1"
                          }`}
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleStartRename(conv)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                          >
                            <Pencil
                              className="h-3.5 w-3.5 shrink-0 text-slate-400"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {t("renameConversation")}
                            </span>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => void handleDelete(conv.id)}
                            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-xs font-semibold text-red-600 transition-colors hover:bg-red-500/10 dark:text-red-400"
                          >
                            <Trash2
                              className="h-3.5 w-3.5 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="truncate">
                              {t("deleteConversation")}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
