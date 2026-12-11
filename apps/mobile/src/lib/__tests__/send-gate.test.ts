// #423 regression lock: the mobile composer must not let two sends start in
// the same tick, and same-tick message ids must stay distinct.
import { describe, expect, it } from "vitest";
import { createSendGate } from "../send-gate";
import { uuid4 } from "../uuid";

describe("createSendGate", () => {
  it("lets the first call through and blocks a second in the same tick", () => {
    const gate = createSendGate();
    expect(gate.tryAcquire()).toBe(true);
    expect(gate.isActive()).toBe(true);
    expect(gate.tryAcquire()).toBe(false);
    expect(gate.isActive()).toBe(true);
  });

  it("accepts the next send after release, including after a failed send", () => {
    const gate = createSendGate();
    expect(gate.tryAcquire()).toBe(true);
    // finally path after the request threw
    gate.release();
    expect(gate.isActive()).toBe(false);
    expect(gate.tryAcquire()).toBe(true);
  });

  it("stays released when release runs more than once", () => {
    const gate = createSendGate();
    gate.tryAcquire();
    gate.release();
    gate.release();
    expect(gate.isActive()).toBe(false);
    expect(gate.tryAcquire()).toBe(true);
  });
});

describe("uuid4 message ids", () => {
  it("gives every message minted in one tick its own id", () => {
    const ids = new Set(Array.from({ length: 500 }, () => uuid4()));
    expect(ids.size).toBe(500);
  });
});
