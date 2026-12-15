// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./veil-scan", () => ({ VeilScan: ({ children }: { children: React.ReactNode }) => children }));

import { LandingFaq } from "./landing-faq";
import { PayloadComparison } from "./payload-comparison";
import { PrivacyBoundary } from "./privacy-boundary";

describe("landing page information architecture", () => {
  it("exposes the privacy boundary as an ordered, honest three-party explanation", () => {
    render(<PrivacyBoundary />);

    expect(screen.getByRole("heading", { name: "Who sees what, and where it stops" })).toBeVisible();
    for (const role of ["Issuer", "VeilPass login", "Host dApp"]) {
      expect(screen.getByRole("list", { name: `What the ${role} holds` })).toBeVisible();
    }
    expect(screen.getByRole("list", { name: "What the Host dApp holds" })).toHaveTextContent("no address");
    expect(screen.getByText(/does not provide network anonymity/i)).toBeVisible();
  });

  it("renders the payload comparison as a semantic table with withheld fields named in text", () => {
    render(<PayloadComparison />);

    const table = screen.getByRole("table");
    expect(within(table).getByRole("columnheader", { name: "What the host can learn" })).toBeInTheDocument();
    const address = within(table).getByRole("row", { name: /Stellar wallet address/ });
    expect(address).toHaveTextContent("GBRP…6K2P");
    expect(address).toHaveTextContent("Withheld");
    expect(within(table).getByText("eligible: true")).toBeVisible();
  });

  it("keeps one FAQ answer open at a time and exposes expanded state", () => {
    render(<LandingFaq />);

    const privacy = screen.getByRole("button", { name: "Does VeilPass make the user anonymous?" });
    const deployment = screen.getByRole("button", { name: "Can I deploy this from the frontend folder?" });
    expect(privacy).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(privacy.getAttribute("aria-controls")!)).not.toHaveAttribute("inert");

    fireEvent.click(deployment);

    expect(privacy).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById(privacy.getAttribute("aria-controls")!)).toHaveAttribute("inert");
    expect(deployment).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(/Set Vercel's Root Directory to frontend/)).toBeInTheDocument();

    fireEvent.click(deployment);
    expect(deployment).toHaveAttribute("aria-expanded", "false");
  });
});
