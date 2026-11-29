import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { FacultyBadge } from "../FacultyBadge";

// #277 — the badge is presentational: core branding (null) renders
// NOTHING (spec 052's byte-identical contract); preset deployments render
// the faculty display name chip.
describe("FacultyBadge", () => {
  it("renders nothing for core branding (null name)", () => {
    const { container } = render(<FacultyBadge facultyName={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing for an empty name (defensive)", () => {
    const { container } = render(<FacultyBadge facultyName="" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the faculty display name for preset deployments", () => {
    render(<FacultyBadge facultyName="MASNU-X" />);
    expect(screen.getByText("MASNU-X")).toBeInTheDocument();
    expect(screen.getByTitle("MASNU-X")).toBeInTheDocument();
  });
});
