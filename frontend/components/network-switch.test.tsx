// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const network = vi.hoisted(() => ({ stellarNetwork: { isMainnet: false } }));
vi.mock("@/lib/stellar/network", () => network);

describe("NetworkSwitch", () => {
  it("only names the network without a peer", async () => {
    const { NetworkSwitch } = await import("./network-switch");
    render(<NetworkSwitch />);
    expect(screen.getByText("Testnet")).toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("marks Mainnet as current and links to Testnet when a peer is configured", async () => {
    network.stellarNetwork.isMainnet = true;
    vi.resetModules();
    const { NetworkSwitch } = await import("./network-switch");
    render(<NetworkSwitch peerHref="https://app-a-testnet.veilpass.dev" />);
    expect(screen.getByText("Mainnet")).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("link", { name: "Testnet" })).toHaveAttribute("href", "https://app-a-testnet.veilpass.dev");
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});
