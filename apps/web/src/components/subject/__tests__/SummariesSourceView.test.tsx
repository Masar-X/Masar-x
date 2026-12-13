// Spec 071 (#465) — Official/Community segments in the lecture summaries view.
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { nextIntlMockFactory } from "@/test/mocks/next-intl";

vi.mock("next-intl", () => nextIntlMockFactory());
vi.mock("@/lib/metrics-client", () => ({ trackFileDownload: vi.fn() }));

import { SummariesSourceView } from "../SummariesSourceView";
import type { MaterialSummaryRow } from "../material";

const row = (
  id: string,
  source: MaterialSummaryRow["source"],
  extra: Partial<MaterialSummaryRow> = {},
): MaterialSummaryRow => ({
  id,
  title: `title-${id}`,
  status: "approved",
  created_at: "2026-09-01T00:00:00Z",
  source,
  ...extra,
});

describe("SummariesSourceView", () => {
  const rows = [row("o1", "official", { user_id: "doctor-1", verified_by: "doctor-1" }), row("c1", "community")];

  it("opens on official material and badges it, without the community notice", () => {
    render(<SummariesSourceView summaries={rows} />);
    expect(screen.getByRole("tab", { name: /subjectPage\.material\.official/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("title-o1")).toBeInTheDocument();
    expect(screen.queryByText("title-c1")).not.toBeInTheDocument();
    expect(screen.getByTestId("provenance-badge")).toHaveTextContent(
      "subjectPage.material.badges.doctor",
    );
    expect(screen.queryByText("subjectPage.material.communityNotice")).not.toBeInTheDocument();
  });

  it("shows the standing notice on the community segment and no badge", () => {
    render(<SummariesSourceView summaries={rows} />);
    fireEvent.click(screen.getByRole("tab", { name: /subjectPage\.material\.community/ }));
    expect(screen.getByText("subjectPage.material.communityNotice")).toBeInTheDocument();
    expect(screen.getByText("title-c1")).toBeInTheDocument();
    expect(screen.queryByText("title-o1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("provenance-badge")).not.toBeInTheDocument();
  });

  it("opens on community when there is no official material yet", () => {
    render(<SummariesSourceView summaries={[row("c1", "community"), row("c2", undefined)]} />);
    expect(screen.getByRole("tab", { name: /subjectPage\.material\.community/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByText("title-c1")).toBeInTheDocument();
    expect(screen.getByText("title-c2")).toBeInTheDocument();
  });

  it("states an empty official segment plainly instead of borrowing community rows", () => {
    render(<SummariesSourceView summaries={[row("c1", "community")]} />);
    fireEvent.click(screen.getByRole("tab", { name: /subjectPage\.material\.official/ }));
    expect(screen.getByText("subjectPage.material.officialEmpty")).toBeInTheDocument();
    expect(screen.queryByText("title-c1")).not.toBeInTheDocument();
    expect(screen.queryByTestId("provenance-badge")).not.toBeInTheDocument();
  });

  it("gives the empty community segment its own copy", () => {
    render(<SummariesSourceView summaries={[row("o1", "official", { user_id: "d", verified_by: "d" })]} />);
    fireEvent.click(screen.getByRole("tab", { name: /subjectPage\.material\.community/ }));
    expect(screen.getByText("subjectPage.material.communityEmpty")).toBeInTheDocument();
  });

  it("counts each side", () => {
    render(<SummariesSourceView summaries={[...rows, row("c2", "community")]} />);
    expect(screen.getByRole("tab", { name: "subjectPage.material.official (1)" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "subjectPage.material.community (2)" })).toBeInTheDocument();
  });

  it("uses the faculty wording for a row someone else approved", () => {
    render(
      <SummariesSourceView
        summaries={[row("o2", "official", { user_id: "admin-1", verified_by: "doctor-1" })]}
      />,
    );
    expect(screen.getByTestId("provenance-badge")).toHaveTextContent(
      "subjectPage.material.badges.faculty",
    );
  });
});
