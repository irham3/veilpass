import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { revoke, revocationHashes, publishCredentialRoot, readRevocationState } = vi.hoisted(() => ({ revoke: vi.fn(), revocationHashes: vi.fn(), publishCredentialRoot: vi.fn(), readRevocationState: vi.fn() }));
vi.mock("@/lib/server/credential-tree", () => ({ credentialTreeStore: { revoke, revocationHashes } }));
vi.mock("@/lib/server/root-publisher", () => ({ publishCredentialRoot }));
vi.mock("@/packages/shared/src/contract", () => ({ readRevocationState, readGateState: async () => ({ epoch: 4, credential_root: Uint8Array.from([1, 2]) }) }));

import { removeContractRevocations, revokeCredential } from "./credential-revocation";

beforeEach(() => {
  revoke.mockReset().mockResolvedValue("revoked");
  publishCredentialRoot.mockReset();
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_CONTRACT_ID", "CCONTRACT");
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_SOURCE_ACCOUNT", "GSOURCE");
});
afterEach(() => vi.unstubAllEnvs());

it("publishes the revoked root against the live root and epoch", async () => {
  await expect(revokeCredential("gate", "aa")).resolves.toBe("revoked");
  const input = revoke.mock.calls[0][0];
  expect(input).toMatchObject({ gateId: "gate", revocationHash: "aa", contractRoot: "0102" });
  await expect(input.readGateRoot()).resolves.toBe("0102");
  await input.publishRoot("new-root", "0102");
  expect(publishCredentialRoot).toHaveBeenCalledWith({ gateId: "gate", expectedEpoch: 4, currentRoot: "0102", newRoot: "new-root" });
});

it("removes only credentials the contract lists as revoked", async () => {
  revocationHashes.mockResolvedValue(["aa", "bb", "cc"]);
  readRevocationState.mockImplementation(async ({ revocationHash }: { revocationHash: string }) => revocationHash !== "bb");
  revoke.mockResolvedValueOnce("already_revoked");
  await expect(removeContractRevocations("gate")).resolves.toEqual({ checked: 3, removed: 1 });
  expect(revoke.mock.calls.map(([input]) => input.revocationHash)).toEqual(["aa", "cc"]);
});

it("refuses to run without the live contract", async () => {
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_CONTRACT_ID", "");
  await expect(removeContractRevocations("gate")).rejects.toThrow("Live gate configuration");
});
