"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Conversation } from "@/types/database";
import type { ZaneStatus } from "@/components/ai/ZaneAvatar";

/**
 * Lightweight bridge (spec 067) connecting the `/ai-assistant` page to the
 * unified app navigation shell (`SideNav` on desktop, `MobileNav` on mobile).
 *
 * Strictly Supabase-free (T-009 ratchet): zero queries run outside
 * `/ai-assistant`. When no assistant page is mounted, `isAssistantActive` is
 * `false` and all actions are safe no-ops. Action callbacks are ref-backed so
 * updating closures on the page never triggers unnecessary consumer re-renders.
 */

export interface ZaneSidebarState {
  isAssistantActive: boolean;
  status: ZaneStatus;
  isSignedIn: boolean;
  conversations: Conversation[];
  activeId: string | null;
  loading: boolean;
  hasMore: boolean;
}

export interface ZaneSidebarActions {
  loadMore: () => void | Promise<void>;
  refresh: () => void | Promise<void>;
  onSwitch: (id: string) => void | Promise<void>;
  onDelete: (id: string) => void | Promise<void>;
  onRename: (id: string, title: string) => Promise<boolean>;
  onNewChat: () => void;
}

export type ZaneSidebarRegistration = Omit<ZaneSidebarState, "isAssistantActive"> &
  ZaneSidebarActions;

export type ZaneSidebarContextValue = ZaneSidebarState & ZaneSidebarActions;

const INACTIVE_STATE: ZaneSidebarState = {
  isAssistantActive: false,
  status: "idle",
  isSignedIn: false,
  conversations: [],
  activeId: null,
  loading: false,
  hasMore: false,
};

const NOOP_ACTIONS: ZaneSidebarActions = {
  loadMore: () => {},
  refresh: () => {},
  onSwitch: () => {},
  onDelete: () => {},
  onRename: async () => false,
  onNewChat: () => {},
};

const DEFAULT_CONTEXT_VALUE: ZaneSidebarContextValue = {
  ...INACTIVE_STATE,
  ...NOOP_ACTIONS,
};

interface ZaneSidebarRegistry {
  sync: (token: symbol, registration: ZaneSidebarRegistration) => void;
  unregister: (token: symbol) => void;
}

const ZaneSidebarContext = createContext<ZaneSidebarContextValue>(DEFAULT_CONTEXT_VALUE);
const ZaneSidebarRegistryContext = createContext<ZaneSidebarRegistry | null>(null);

export function ZaneSidebarProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<ZaneSidebarState>(INACTIVE_STATE);
  const actionsRef = useRef<ZaneSidebarActions>(NOOP_ACTIONS);
  const activeTokenRef = useRef<symbol | null>(null);

  const sync = useCallback((token: symbol, next: ZaneSidebarRegistration) => {
    activeTokenRef.current = token;
    actionsRef.current = {
      loadMore: next.loadMore,
      refresh: next.refresh,
      onSwitch: next.onSwitch,
      onDelete: next.onDelete,
      onRename: next.onRename,
      onNewChat: next.onNewChat,
    };

    setState((prev) => {
      if (
        prev.isAssistantActive === true &&
        prev.status === next.status &&
        prev.isSignedIn === next.isSignedIn &&
        prev.conversations === next.conversations &&
        prev.activeId === next.activeId &&
        prev.loading === next.loading &&
        prev.hasMore === next.hasMore
      ) {
        return prev;
      }
      return {
        isAssistantActive: true,
        status: next.status,
        isSignedIn: next.isSignedIn,
        conversations: next.conversations,
        activeId: next.activeId,
        loading: next.loading,
        hasMore: next.hasMore,
      };
    });
  }, []);

  const unregister = useCallback((token: symbol) => {
    if (activeTokenRef.current !== token) return;
    activeTokenRef.current = null;
    actionsRef.current = NOOP_ACTIONS;
    setState(INACTIVE_STATE);
  }, []);

  const registry = useMemo<ZaneSidebarRegistry>(
    () => ({ sync, unregister }),
    [sync, unregister],
  );

  // Ref-backed stable callbacks — consumers never re-render merely because the
  // assistant page recreated a closure while typing or streaming.
  const stableActions = useMemo<ZaneSidebarActions>(
    () => ({
      loadMore: () => actionsRef.current.loadMore(),
      refresh: () => actionsRef.current.refresh(),
      onSwitch: (id: string) => actionsRef.current.onSwitch(id),
      onDelete: (id: string) => actionsRef.current.onDelete(id),
      onRename: (id: string, title: string) => actionsRef.current.onRename(id, title),
      onNewChat: () => actionsRef.current.onNewChat(),
    }),
    [],
  );

  const value = useMemo<ZaneSidebarContextValue>(
    () => ({
      ...state,
      ...stableActions,
    }),
    [state, stableActions],
  );

  return (
    <ZaneSidebarRegistryContext.Provider value={registry}>
      <ZaneSidebarContext.Provider value={value}>{children}</ZaneSidebarContext.Provider>
    </ZaneSidebarRegistryContext.Provider>
  );
}

/**
 * Read the live ZANE sidebar state and ref-backed action callbacks. Safe to
 * call outside `ZaneSidebarProvider` (returns an inactive default snapshot).
 */
export function useZaneSidebar(): ZaneSidebarContextValue {
  return useContext(ZaneSidebarContext);
}

/**
 * Register the active `/ai-assistant` page's state and callbacks with the
 * enclosing `ZaneSidebarProvider`. Automatically unregisters on unmount.
 */
export function useRegisterZaneSidebar(registration: ZaneSidebarRegistration): void {
  const registry = useContext(ZaneSidebarRegistryContext);
  const tokenRef = useRef<symbol | null>(null);

  useEffect(() => {
    if (!registry) return;
    if (!tokenRef.current) tokenRef.current = Symbol("zane-sidebar");
    registry.sync(tokenRef.current, registration);
  });

  useEffect(() => {
    if (!registry) return;
    if (!tokenRef.current) tokenRef.current = Symbol("zane-sidebar");
    const token = tokenRef.current;
    return () => {
      registry.unregister(token);
    };
  }, [registry]);
}
