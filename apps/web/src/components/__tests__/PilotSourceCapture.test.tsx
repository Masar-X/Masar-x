// #456: a survey link can land anywhere, so the source is captured by a
// null-rendering component in the locale layout, not only on /signup.
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { PILOT_SOURCE_COOKIE } from "@/lib/pilot";
import { PilotSourceCapture } from "../PilotSourceCapture";

function pilotCookie() {
  const part = document.cookie
    .split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${PILOT_SOURCE_COOKIE}=`));
  return part ? decodeURIComponent(part.split("=").slice(1).join("=")) : null;
}

beforeEach(() => {
  document.cookie = `${PILOT_SOURCE_COOKIE}=; Max-Age=0; Path=/`;
});

describe("PilotSourceCapture", () => {
  it("stores the source from ?src= and renders nothing", () => {
    window.history.replaceState({}, "", "/ar?src=group-2");
    const { container } = render(<PilotSourceCapture />);
    expect(container).toBeEmptyDOMElement();
    expect(pilotCookie()).toBe("group-2");
  });

  it("leaves the cookie alone when the page has no source", () => {
    window.history.replaceState({}, "", "/ar");
    render(<PilotSourceCapture />);
    expect(pilotCookie()).toBeNull();
  });

  it("does not throw when the source is junk", () => {
    window.history.replaceState({}, "", "/ar?src=not%20a%20slug");
    expect(() => render(<PilotSourceCapture />)).not.toThrow();
    expect(pilotCookie()).toBeNull();
  });
});
