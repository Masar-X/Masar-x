// ZANE identity icon — guards the traced master paths (public/zane/zane-bot.svg)
// staying a single-color currentColor silhouette that inherits button colors.
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { ZaneBotIcon } from "../ZaneBotIcon";

describe("ZaneBotIcon", () => {
  it("renders the 512-viewBox bot mark as a currentColor fill icon", () => {
    const { container } = render(<ZaneBotIcon className="w-5 h-5" />);
    const svg = container.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("viewBox", "0 0 512 512");
    expect(svg).toHaveAttribute("fill", "currentColor");
    expect(svg?.querySelectorAll("path")).toHaveLength(4);
  });

  it("forwards className like the lucide set it sits beside", () => {
    const { container } = render(
      <ZaneBotIcon className="w-6 h-6 text-cyan-300" />,
    );
    expect(container.querySelector("svg")?.getAttribute("class")).toContain(
      "text-cyan-300",
    );
  });
});
