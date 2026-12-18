// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const network = vi.hoisted(() => ({ stellarNetwork: { isMainnet: false } }));
vi.mock("@/lib/stellar/network", () => network);

describe("NetworkBadge", () => {
  it("marks Testnet as test money and offers no switch without a peer", async () => {
    const { NetworkBadge } = await import("./network-badge");
    render(<NetworkBadge />);
    expect(screen.getByText("Testnet")).toBeInTheDocument();
    expect(screen.getByText("· test XLM only")).toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("names the Mainnet beta and links to Testnet when a peer is configured", async () => {
    network.stellarNetwork.isMainnet = true;
    vi.resetModules();
    const { NetworkBadge } = await import("./network-badge");
    render(<NetworkBadge tone="light" switchHref="https://app-a.veilpass.dev" />);
    expect(screen.getByText("Mainnet beta")).toBeInTheDocument();
    expect(screen.queryByText("· test XLM only")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Switch to Testnet" })).toHaveAttribute("href", "https://app-a.veilpass.dev");
  });
});
