import { beforeEach, describe, expect, it, vi } from "vitest";

const lobstrSdk = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_STELLAR_NETWORK = "PUBLIC";
  process.env.NEXT_PUBLIC_STELLAR_RPC_URL = "https://rpc.example";
  return { isConnected: vi.fn(), getPublicKey: vi.fn(), signMessage: vi.fn(), signTransaction: vi.fn() };
});
vi.mock("@stellar/varial-sdk", () => ({}));
vi.mock("@lobstrco/signer-extension-api", () => lobstrSdk);

import { enrollmentWallets } from "./wallets";

const lobstr = enrollmentWallets.at(-1)!;

describe("LOBSTR on Mainnet", () => {
  beforeEach(() => {
    lobstrSdk.isConnected.mockResolvedValue(true);
    lobstrSdk.getPublicKey.mockResolvedValue("GWALLET");
    lobstrSdk.signMessage.mockResolvedValue({ signedMessage: "signature", signerAddress: "GWALLET" });
    lobstrSdk.signTransaction.mockResolvedValue("signed-xdr");
  });

  it("answers like the other wallets and claims no network", async () => {
    expect(lobstr.name).toBe("LOBSTR");
    expect(lobstr.getNetwork).toBeUndefined();
    await expect(lobstr.isAvailable()).resolves.toBe(true);
    await expect(lobstr.getAddress()).resolves.toEqual({ address: "GWALLET" });
    await expect(lobstr.signMessage("message", "GWALLET")).resolves.toEqual({ signedMessage: "signature", signerAddress: "GWALLET" });
    await expect(lobstr.signTransaction("xdr", "GWALLET")).resolves.toEqual({ signedTxXdr: "signed-xdr" });
  });

  it("turns a refusal or an empty reply into an answer without a signature", async () => {
    lobstrSdk.getPublicKey.mockRejectedValue(new Error("User declined access"));
    await expect(lobstr.getAddress()).resolves.toMatchObject({ error: { message: "User declined access" } });
    lobstrSdk.signMessage.mockResolvedValue(null);
    await expect(lobstr.signMessage("message", "GWALLET")).resolves.toEqual({});
  });
});
