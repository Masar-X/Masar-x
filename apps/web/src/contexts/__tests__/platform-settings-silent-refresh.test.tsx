import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

// Spec 063 (audit RENDER-3): a warm queryCache must surface synchronously —
// no loading flip at boot and no consumer churn on a cache-hit refetch
// (the memoized context value keeps its identity). Cold boot keeps the
// loading spinner semantics. queryCache runs FOR REAL (the settings key is
// part of the fetch contract), mirroring PlatformSettingsContext.test.tsx.
const { chain } = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("@/test/mocks/supabase");
  return { chain: createSupabaseMock({ data: null, error: null }) };
});

vi.mock("@/lib/supabase", () => ({ supabase: chain.supabase }));

import {
  PlatformSettingsProvider,
  useOptionalPlatformSettingsContext,
} from "../PlatformSettingsContext";
import { queryCache, cacheKeys, cacheTTL } from "@/lib/queryCache";

let renders = 0;

function CountingProbe() {
  const ctx = useOptionalPlatformSettingsContext();
  if (!ctx) return <div data-testid="ctx">undefined</div>;
  renders += 1;
  return (
    <div>
      <span data-testid="semester">{ctx.defaultSemester}</span>
      <span data-testid="loading">{String(ctx.loading)}</span>
      <button onClick={() => void ctx.fetchSettings()}>refresh</button>
    </div>
  );
}

beforeEach(() => {
  chain.calls.length = 0;
  chain.respondWith({ data: null, error: null });
  // The unmount cleanup awaits removeChannel — the chain mock returns
  // undefined, which would crash `.catch` on teardown.
  chain.supabase.removeChannel.mockImplementation(() => Promise.resolve());
  queryCache.delete(cacheKeys.settings());
  renders = 0;
});

describe("PlatformSettings silent refresh (spec 063 / RENDER-3)", () => {
  it("boots from a warm cache in a single render and refetches silently", async () => {
    const cached = { default_semester: 2 };
    queryCache.set(cacheKeys.settings(), cached, cacheTTL.settings);

    render(
      <PlatformSettingsProvider>
        <CountingProbe />
      </PlatformSettingsProvider>,
    );

    // Warm boot: no loading flip, cache value surfaced on the first paint.
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(screen.getByTestId("semester")).toHaveTextContent("2");
    expect(renders).toBe(1);

    // A cache-hit refetch is silent: the value reference is unchanged, so
    // the memoized context value keeps its identity and consumers bail.
    fireEvent.click(screen.getByRole("button", { name: "refresh" }));
    await act(async () => {});
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(renders).toBe(1);
  });

  it("cold boot keeps the spinner and settles after the fetch", async () => {
    render(
      <PlatformSettingsProvider>
        <CountingProbe />
      </PlatformSettingsProvider>,
    );

    // Cold boot: the empty cache leaves loading true until the fetch
    // settles (initial render + the settle render — the designed spinner).
    expect(screen.getByTestId("loading")).toHaveTextContent("true");
    expect(renders).toBe(1);

    await act(async () => {});
    expect(screen.getByTestId("loading")).toHaveTextContent("false");
    expect(renders).toBe(2);
  });
});
