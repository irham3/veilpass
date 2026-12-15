import { describe, expect, it } from "vitest";

import { chooseSecret, walletTagFor } from "./renewal";
import type { StoredCredential } from "./schema";

const address = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const otherAddress = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBXYZ";

function stored(overrides: Partial<StoredCredential> = {}): StoredCredential {
  const field = "ab".repeat(32);
  return {
    gateId: "premium-holder",
    epoch: 1,
    commitment: field,
    credentialRoot: field,
    leafNonce: field,
    merklePath: Array.from({ length: 16 }, () => field),
    pathIsRight: Array.from({ length: 16 }, () => false),
    revocationHash: field,
    expiresAt: "2030-01-01T00:00:00.000Z",
    issuerPublicKey: "GISSUER",
    issuerSignature: "signature",
    subjectSecret: "kept-secret",
    credentialSalt: field,
    storedAt: "2026-09-22T00:00:00.000Z",
    ...overrides,
  };
}

describe("choosing the secret for an enrollment", () => {
  it("makes a new secret when the browser holds no credential", () => {
    expect(chooseSecret(null, address)).toEqual({ kind: "new" });
  });

  it("reuses the stored secret for the same wallet, even after the credential expired", () => {
    const expired = stored({ walletTag: walletTagFor(address), expiresAt: "2020-01-01T00:00:00.000Z" });
    expect(chooseSecret(expired, address)).toEqual({ kind: "reuse", subjectSecret: "kept-secret" });
  });

  it("asks before a different wallet replaces the credential", () => {
    expect(chooseSecret(stored({ walletTag: walletTagFor(otherAddress) }), address)).toEqual({ kind: "ask-different", existingTag: "GBBBBB…BBBXYZ" });
  });

  it("asks when a credential saved before wallet tags existed cannot say which wallet it came from", () => {
    expect(chooseSecret(stored(), address)).toEqual({ kind: "ask-unknown" });
  });

  it("labels a wallet with its first and last six characters", () => {
    expect(address).toHaveLength(56);
    expect(walletTagFor(address)).toBe("GAAAAA…AAAWHF");
  });
});
