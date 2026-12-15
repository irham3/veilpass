import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { readGateState, updateRoot, signAndSend, clientOptions } = vi.hoisted(() => ({
  readGateState: vi.fn(),
  updateRoot: vi.fn(),
  signAndSend: vi.fn(),
  clientOptions: vi.fn(),
}));
vi.mock("@/packages/shared/src/contract", () => ({ readGateState }));
vi.mock("@/packages/contract-bindings/src", () => ({ Client: class { constructor(options: unknown) { clientOptions(options); } update_root = updateRoot; } }));

import { publishCredentialRoot, RootPublicationRejectedError, RootPublicationUnconfirmedError } from "./root-publisher";

const owner = Keypair.fromRawEd25519Seed(Buffer.alloc(32, 9));
const root = "1".repeat(64);
const initialRoot = "0".repeat(64);
const input = { gateId: "premium-holder", expectedEpoch: 1, currentRoot: initialRoot, newRoot: root };
const state = (credentialRoot: string, epoch = 1, publicKey = owner.publicKey()) => ({
  owner: publicKey,
  epoch,
  credential_root: Buffer.from(credentialRoot, "hex"),
});

beforeEach(() => {
  vi.stubEnv("VEILPASS_GATE_OWNER_SECRET", owner.secret());
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_CONTRACT_ID", "CDENQIJD2CJJPBW74JQWF35SPRFK53XPF6FFFBJTD2UYESHI6I7CHYEK");
  readGateState.mockReset().mockResolvedValueOnce(state(initialRoot)).mockResolvedValueOnce(state(root));
  updateRoot.mockReset().mockImplementation(() => ({ signAndSend }));
  signAndSend.mockReset().mockResolvedValue({ result: { isErr: () => false } });
  clientOptions.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("gate root publisher", () => {
  it("publishes and confirms the exact proposed root at the expected epoch", async () => {
    await publishCredentialRoot(input);
    expect(updateRoot).toHaveBeenCalledWith({
      owner: owner.publicKey(), gate_id: input.gateId, expected_epoch: 1, expected_root: Buffer.from(initialRoot, "hex"), new_root: Buffer.from(root, "hex"),
    }, { timeoutInSeconds: 180 });
    expect(clientOptions).toHaveBeenCalledWith(expect.objectContaining({ contractId: process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID, publicKey: owner.publicKey() }));
    expect(readGateState).toHaveBeenCalledTimes(2);
  });

  it("does not send a transaction when config, ownership, epoch, or current root is wrong", async () => {
    vi.stubEnv("VEILPASS_GATE_OWNER_SECRET", "");
    await expect(publishCredentialRoot(input)).rejects.toThrow("not configured");
    vi.stubEnv("VEILPASS_GATE_OWNER_SECRET", owner.secret());

    readGateState.mockReset().mockResolvedValue(state(initialRoot, 1, Keypair.fromRawEd25519Seed(Buffer.alloc(32, 10)).publicKey()));
    await expect(publishCredentialRoot(input)).rejects.toThrow("does not own");

    readGateState.mockReset().mockResolvedValue(state(initialRoot, 2));
    await expect(publishCredentialRoot(input)).rejects.toThrow("epoch changed");

    readGateState.mockReset().mockResolvedValue(state("2".repeat(64)));
    await expect(publishCredentialRoot(input)).rejects.toThrow("root changed");
    expect(updateRoot).not.toHaveBeenCalled();
  });

  it("types every refusal that leaves the root unchanged as rejected", async () => {
    readGateState.mockReset().mockResolvedValue(state(initialRoot, 1, Keypair.fromRawEd25519Seed(Buffer.alloc(32, 10)).publicKey()));
    await expect(publishCredentialRoot(input)).rejects.toBeInstanceOf(RootPublicationRejectedError);
    readGateState.mockReset().mockResolvedValue(state(initialRoot, 2));
    await expect(publishCredentialRoot(input)).rejects.toBeInstanceOf(RootPublicationRejectedError);
    readGateState.mockReset().mockResolvedValue(state("2".repeat(64)));
    await expect(publishCredentialRoot(input)).rejects.toBeInstanceOf(RootPublicationRejectedError);

    readGateState.mockReset().mockResolvedValue(state(initialRoot));
    signAndSend.mockResolvedValueOnce({ result: { isErr: () => true, unwrapErr: () => new Error("rejected") } });
    const error = await publishCredentialRoot(input).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RootPublicationRejectedError);
    expect(error).toMatchObject({ name: "RootPublicationRejectedError", message: expect.stringContaining("Gate root update was rejected") });
  });

  it("does not send a transaction whose preparation outlived the budget", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValueOnce(0).mockReturnValue(60_001);
    await expect(publishCredentialRoot(input)).rejects.toThrow(RootPublicationRejectedError);
    expect(signAndSend).not.toHaveBeenCalled();
    now.mockRestore();
  });

  it("retries a lagging read-back until it shows the new root", async () => {
    readGateState.mockReset()
      .mockResolvedValueOnce(state(initialRoot))
      .mockResolvedValueOnce(state(initialRoot))
      .mockRejectedValueOnce(new Error("rpc hiccup"))
      .mockResolvedValueOnce(state(root));
    await publishCredentialRoot(input, [0, 0]);
    expect(readGateState).toHaveBeenCalledTimes(4);
  });

  it("reports a read-back that never matches as unconfirmed and logs it once", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    readGateState.mockReset().mockResolvedValue(state(initialRoot));
    const error = await publishCredentialRoot(input, [0, 0]).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(RootPublicationUnconfirmedError);
    expect(error).toMatchObject({ name: "RootPublicationUnconfirmedError", message: expect.stringContaining("not confirmed") });
    expect(readGateState).toHaveBeenCalledTimes(4);
    expect(log).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ event: "root_publication_ambiguous", gateId: input.gateId }));
  });

  it("treats a failed send as unconfirmed because the transaction may have landed", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    signAndSend.mockRejectedValueOnce(new Error("socket hang up"));
    await expect(publishCredentialRoot(input)).rejects.toThrow(expect.objectContaining({ name: "RootPublicationUnconfirmedError", message: "socket hang up" }));
    signAndSend.mockRejectedValueOnce("offline");
    readGateState.mockReset().mockResolvedValue(state(initialRoot));
    await expect(publishCredentialRoot(input)).rejects.toBeInstanceOf(RootPublicationUnconfirmedError);
  });
});
