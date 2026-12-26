// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.NEXT_PUBLIC_STELLAR_NETWORK = "PUBLIC";
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL = "https://rpc.example";
});
vi.mock("@stellar/varial-sdk", () => ({
  isConnected: vi.fn(async () => ({ isConnected: true })),
  requestAccess: vi.fn(async () => ({ address: "GWALLET" })),
  getNetworkDetails: vi.fn(async () => ({ networkPassphrase: "Public Global Stellar Network ; September 2015" })),
  signMessage: vi.fn(),
  signTransaction: vi.fn(),
}));
vi.mock("@lobstrco/signer-extension-api", () => ({ isConnected: async () => true, getPublicKey: async () => "GLOBSTR" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/packages/credential/src/store", () => ({ loadCredential: async () => null, saveCredential: vi.fn(), assertCredentialStorageWritable: async () => undefined, requestPersistentStorage: async () => true }));
vi.mock("@/packages/proof/src/noir", () => ({ createCredentialSecrets: vi.fn(), warmProver: vi.fn() }));

import { EnrollmentFlow } from "./enrollment-flow";

async function enrollWithoutBalance(buttonName: string) {
  fireEvent.click(screen.getAllByRole("checkbox").at(-1)!);
  fireEvent.click(screen.getByRole("button", { name: buttonName }));
  await screen.findByText(/then try again/);
}

describe("enrollment on Mainnet", () => {
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ eligible: false }) }))));
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

  it("never offers the demo faucet for an issued asset", async () => {
    render(<EnrollmentFlow assetRule={{ type: "credit", code: "USDC", issuer: "GISSUER", minimum: 5 }} />);
    expect(screen.queryByText(/prepare demo wallet/i)).not.toBeInTheDocument();
    await enrollWithoutBalance("Enroll this wallet");
    expect(screen.getByText(/Use a wallet that already holds it/)).toBeInTheDocument();
    expect(screen.queryByText(/prepare demo wallet/i)).not.toBeInTheDocument();
  });

  it("checks a LOBSTR account on the issuer's network, since LOBSTR cannot name its own", async () => {
    render(<EnrollmentFlow assetRule={{ type: "native", code: "XLM", minimum: 1 }} />);
    fireEvent.click(screen.getByRole("radio", { name: "LOBSTR" }));
    await enrollWithoutBalance("Connect LOBSTR and enroll");
    expect(fetch).toHaveBeenCalledWith("/api/enrollment/eligibility", expect.objectContaining({ body: JSON.stringify({ address: "GLOBSTR" }) }));
  });

  it("does not point Mainnet users to Friendbot", async () => {
    render(<EnrollmentFlow assetRule={{ type: "native", code: "XLM", minimum: 1 }} />);
    await enrollWithoutBalance("Connect Varial and enroll");
    expect(screen.getByText(/Add XLM to it/)).toBeInTheDocument();
    expect(screen.queryByText(/friendbot/i)).not.toBeInTheDocument();
  });
});
