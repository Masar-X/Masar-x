/**
 * Synchronous in-flight gate for the AI assistant composer.
 *
 * The `sending` state only disables the send button on the next render, so
 * two taps (or a keyboard submit plus a tap) in the same tick both passed the
 * `sending` check. The second send then aborted the first request through
 * `abortRef`, and both messages were minted from the same millisecond.
 *
 * This gate is claimed synchronously, before the first await, and released in
 * `finally`, so it closes the same-tick window without changing the rendered
 * `sending` state. Kept as a plain module so it is testable under the mobile
 * node-env vitest project (RN screens are a non-goal there).
 */
export type SendGate = {
  /** Claim the gate. False when a send is already in flight. */
  tryAcquire: () => boolean;
  /** Release the gate — always safe, including after a failed send. */
  release: () => void;
  /** Whether a send currently holds the gate. */
  isActive: () => boolean;
};

export function createSendGate(): SendGate {
  let active = false;
  return {
    tryAcquire() {
      if (active) return false;
      active = true;
      return true;
    },
    release() {
      active = false;
    },
    isActive() {
      return active;
    },
  };
}
