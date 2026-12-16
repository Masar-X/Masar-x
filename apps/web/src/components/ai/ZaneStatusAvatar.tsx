"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion, type PanInfo } from "framer-motion";
import { useTranslations } from "next-intl";
import { ZaneAvatar, type ZaneStatus } from "./ZaneAvatar";

export type ZaneDockState =
  | "top-center"
  | "left"
  | "right"
  | "peek-left"
  | "peek-right";

const AVATAR_SIZE = 48;
const EDGE_MARGIN = 12;
const TOP_OFFSET = 12;
const BOTTOM_SAFE_MARGIN = 16;
/** Visible slice (px) of the 48px avatar when tucked in peek mode (~70% off-screen). */
const PEEK_VISIBLE_PX = 14;
const PEEK_CENTER_OVERHANG = AVATAR_SIZE / 2 - PEEK_VISIBLE_PX;
const DEFAULT_BOUNDS = { width: 390, height: 700 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function getZaneDockCoordinates(
  dock: ZaneDockState,
  y: number,
  boundsWidth: number,
  boundsHeight: number,
): { x: number; y: number; maxY: number } {
  const halfW = boundsWidth / 2;
  const edgeX = Math.max(0, halfW - AVATAR_SIZE / 2 - EDGE_MARGIN);
  const peekX = halfW + PEEK_CENTER_OVERHANG;
  const maxY = Math.max(0, boundsHeight - AVATAR_SIZE - TOP_OFFSET - BOTTOM_SAFE_MARGIN);
  const clampedY = clamp(y, 0, maxY);

  switch (dock) {
    case "top-center":
      return { x: 0, y: 0, maxY };
    case "left":
      return { x: -edgeX, y: clampedY, maxY };
    case "right":
      return { x: edgeX, y: clampedY, maxY };
    case "peek-left":
      return { x: -peekX, y: clampedY, maxY };
    case "peek-right":
      return { x: peekX, y: clampedY, maxY };
  }
}

export function resolveZaneDockTarget({
  currentX,
  currentY,
  offsetX,
  offsetY,
  velocityX,
  boundsWidth,
  boundsHeight,
}: {
  currentX: number;
  currentY: number;
  offsetX: number;
  offsetY: number;
  velocityX: number;
  boundsWidth: number;
  boundsHeight: number;
}): { dock: ZaneDockState; y: number } {
  const halfW = boundsWidth / 2;
  const edgeX = Math.max(0, halfW - AVATAR_SIZE / 2 - EDGE_MARGIN);
  const maxY = Math.max(0, boundsHeight - AVATAR_SIZE - TOP_OFFSET - BOTTOM_SAFE_MARGIN);
  const rawX = currentX + offsetX;
  const clampedY = clamp(currentY + offsetY, 0, maxY);

  const peekThreshold = Math.max(edgeX - 4, halfW * 0.72);
  const flickVelocityThreshold = 450;

  if (
    rawX <= -peekThreshold ||
    (velocityX <= -flickVelocityThreshold && rawX < -halfW * 0.15)
  ) {
    return { dock: "peek-left", y: clampedY };
  }
  if (
    rawX >= peekThreshold ||
    (velocityX >= flickVelocityThreshold && rawX > halfW * 0.15)
  ) {
    return { dock: "peek-right", y: clampedY };
  }

  const centerZone = halfW * 0.28;
  if (Math.abs(rawX) <= centerZone && clampedY <= 72) {
    return { dock: "top-center", y: 0 };
  }

  return { dock: rawX < 0 ? "left" : "right", y: clampedY };
}

/**
 * Compact floating ZANE status avatar (spec 048, refined in spec 067, extended
 * to desktop in #feat-zane-desktop-avatar).
 *
 * - Renders across mobile and desktop during active conversations
 *   (`messages.length > 0`).
 * - Compact 48x48 circular avatar with an integrated status dot on the corner
 *   and a compact `ZANE` pill badge underneath while docked in view.
 * - Outer bounds overlay stays `pointer-events-none` so chat messages remain
 *   scrollable and interactive; only the draggable avatar handle captures
 *   pointer/touch input (`pointer-events-auto touch-none`).
 * - Supports dragging, edge-snapping (`top-center` / `left` / `right`), and
 *   tucking ~70% off-screen (`peek-left` / `peek-right`) with tap-to-restore.
 */
export function ZaneStatusAvatar({ status }: { status: ZaneStatus }) {
  const t = useTranslations("aiAssistant");
  const shouldReduceMotion = useReducedMotion();
  const boundsRef = useRef<HTMLDivElement | null>(null);
  const [bounds, setBounds] = useState(DEFAULT_BOUNDS);
  const [dockState, setDockState] = useState<{
    dock: ZaneDockState;
    y: number;
    snapTick: number;
  }>({
    dock: "top-center",
    y: 0,
    snapTick: 0,
  });

  const wasDraggingRef = useRef(false);
  const suppressClickRef = useRef(false);

  const measureBounds = useCallback(() => {
    const rect = boundsRef.current?.getBoundingClientRect();
    const width =
      rect && rect.width > 0
        ? rect.width
        : typeof window !== "undefined" && window.innerWidth > 0
          ? window.innerWidth
          : DEFAULT_BOUNDS.width;
    const height =
      rect && rect.height > 0
        ? rect.height
        : typeof window !== "undefined" && window.innerHeight > 0
          ? window.innerHeight
          : DEFAULT_BOUNDS.height;

    setBounds((prev) =>
      prev.width === width && prev.height === height ? prev : { width, height },
    );
  }, []);

  useEffect(() => {
    measureBounds();
    const el = boundsRef.current;
    if (el && typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => measureBounds());
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener("resize", measureBounds);
    return () => window.removeEventListener("resize", measureBounds);
  }, [measureBounds]);

  const { dock, y } = dockState;
  const { x: targetX, y: targetY, maxY } = getZaneDockCoordinates(
    dock,
    y,
    bounds.width,
    bounds.height,
  );

  const isPeeked = dock === "peek-left" || dock === "peek-right";
  const statusLabel =
    status === "working" ? t("statusWorking") : t("statusConnected");
  const accessibleLabel = isPeeked
    ? t("showZaneAvatar")
    : `${t("assistantName")} - ${statusLabel}`;

  const handleDragStart = () => {
    wasDraggingRef.current = true;
    suppressClickRef.current = false;
  };

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const moved = Math.hypot(info.offset.x, info.offset.y) > 4;
    if (wasDraggingRef.current && moved) {
      suppressClickRef.current = true;
      setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    wasDraggingRef.current = false;

    const next = resolveZaneDockTarget({
      currentX: targetX,
      currentY: targetY,
      offsetX: info.offset.x,
      offsetY: info.offset.y,
      velocityX: info.velocity.x,
      boundsWidth: bounds.width,
      boundsHeight: bounds.height,
    });

    setDockState((prev) => ({
      dock: next.dock,
      y: next.y,
      snapTick: prev.snapTick + 1,
    }));
  };

  const handleClick = () => {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (dock === "peek-left") {
      setDockState((prev) => ({ ...prev, dock: "left", snapTick: prev.snapTick + 1 }));
    } else if (dock === "peek-right") {
      setDockState((prev) => ({ ...prev, dock: "right", snapTick: prev.snapTick + 1 }));
    }
  };

  const horizontalLimit = bounds.width / 2 + PEEK_CENTER_OVERHANG;

  return (
    <div
      ref={boundsRef}
      className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
    >
      <motion.div
        drag
        dragMomentum={false}
        dragElastic={0.12}
        dragConstraints={{
          left: -horizontalLimit,
          right: horizontalLimit,
          top: 0,
          bottom: maxY,
        }}
        animate={{ x: targetX, y: targetY }}
        transition={
          shouldReduceMotion
            ? { duration: 0 }
            : { type: "spring", stiffness: 380, damping: 32, mass: 0.8 }
        }
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        data-testid="zane-status-avatar"
        data-dock-state={dock}
        data-snap-tick={dockState.snapTick}
        className="pointer-events-auto touch-none cursor-grab active:cursor-grabbing absolute top-3 left-1/2 -ml-6 select-none"
      >
        <button
          type="button"
          onClick={handleClick}
          aria-label={accessibleLabel}
          className="group relative flex h-12 w-12 items-center justify-center rounded-full shadow-lg ring-2 ring-white/80 dark:ring-slate-800/90 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          <ZaneAvatar status={status} className="h-12 w-12 shrink-0" />
          <span
            data-testid="zane-status-dot"
            aria-hidden="true"
            className={`absolute bottom-0 end-0 h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${
              status === "working"
                ? shouldReduceMotion
                  ? "bg-cyan-400"
                  : "bg-cyan-400 animate-pulse"
                : "bg-emerald-500"
            }`}
          />
          {isPeeked && (
            <span
              data-testid="zane-peek-handle"
              aria-hidden="true"
              className={`absolute top-1/2 -translate-y-1/2 h-6 w-1.5 rounded-full shadow-[0_0_8px_rgba(34,211,238,0.8)] ${
                dock === "peek-left" ? "right-0.5" : "left-0.5"
              } ${
                status === "working"
                  ? shouldReduceMotion
                    ? "bg-cyan-400"
                    : "bg-cyan-400 animate-pulse"
                  : "bg-emerald-400"
              }`}
            />
          )}
          <span className="sr-only">{accessibleLabel}</span>
        </button>
        {!isPeeked && (
          <span
            data-testid="zane-status-badge"
            aria-hidden="true"
            className={`pointer-events-none absolute top-full left-1/2 mt-1.5 -translate-x-1/2 whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wider shadow-xs backdrop-blur-md transition-colors ${
              status === "working"
                ? "border-cyan-400/50 bg-cyan-950/85 text-cyan-200 dark:border-cyan-400/40 dark:bg-slate-900/90 dark:text-cyan-300"
                : "border-slate-200/80 bg-white/90 text-slate-700 dark:border-white/10 dark:bg-slate-900/90 dark:text-slate-200"
            }`}
          >
            {t("assistantName")}
          </span>
        )}
      </motion.div>
    </div>
  );
}
