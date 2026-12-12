import { Networks } from "@stellar/stellar-sdk";
import { describe, expect, it } from "vitest";

import { resolveStellarNetwork } from "./network";

describe("resolveStellarNetwork", () => {
  it("defaults to Testnet with its public endpoints", () => {
    expect(resolveStellarNetwork(undefined)).toMatchObject({ name: "TESTNET", isMainnet: false, passphrase: Networks.TESTNET, rpcUrl: "https://soroban-testnet.stellar.org" });
  });

  it("requires an explicit RPC provider on mainnet", () => {
    expect(() => resolveStellarNetwork("PUBLIC")).toThrow("RPC URL");
    expect(resolveStellarNetwork("public", "https://rpc.example.org")).toMatchObject({ isMainnet: true, passphrase: Networks.PUBLIC, horizonUrl: "https://horizon.stellar.org", rpcUrl: "https://rpc.example.org" });
  });

  it("rejects unknown networks instead of guessing", () => {
    expect(() => resolveStellarNetwork("FUTURENET")).toThrow("TESTNET or PUBLIC");
    expect(() => resolveStellarNetwork("toString")).toThrow("TESTNET or PUBLIC");
  });
});
