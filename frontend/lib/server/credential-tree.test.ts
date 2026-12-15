import { describe, expect, it, vi } from "vitest";

import { CREDENTIAL_TREE_DEPTH, CredentialTreeIssueError, chooseCredentialLeafIndex, credentialLeaf, merkleWitnessForLeaf, InMemoryCredentialTreeStore } from "./credential-tree";

const zero = "00".repeat(32);
const expiry = "2099-01-01T00:00:00.000Z";

describe("credential Merkle tree", () => {
  it("uses a fresh random slot, scans after repeated collisions, and reports a full tree", () => {
    expect(chooseCredentialLeafIndex(new Map(), () => 42)).toBe(42);
    const occupied = new Map(Array.from({ length: 65 }, (_, index) => [`0:${index}`, zero]));
    expect(chooseCredentialLeafIndex(occupied, () => 0)).toBe(65);
    const full = new Map(Array.from({ length: 2 ** CREDENTIAL_TREE_DEPTH }, (_, index) => [`0:${index}`, zero]));
    expect(() => chooseCredentialLeafIndex(full, () => 0)).toThrow("Credential tree is full");
  });

  it("marks durable issuance failures with a safe operational stage", () => {
    const error = new CredentialTreeIssueError("persist_tree", "database write failed");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("CredentialTreeIssueError");
    expect(error.stage).toBe("persist_tree");
    expect(error.reason).toBe("database write failed");
  });

  it("never marks a stage at or after publication as before publication", () => {
    expect(new CredentialTreeIssueError("publish_contract_root").beforePublication).toBe(false);
    expect(new CredentialTreeIssueError("persist_tree").beforePublication).toBe(false);
  });

  it("reconciles in memory only by comparing roots, since there is no pending state", async () => {
    const store = new InMemoryCredentialTreeStore();
    await expect(store.reconcile({ gateId: "premium-holder", chainRoot: zero })).resolves.toBe("in_sync");
    await expect(store.reconcile({ gateId: "premium-holder", chainRoot: "01".repeat(32) })).resolves.toBe("diverged");
    await expect(store.status({ gateId: "premium-holder", chainRoot: zero })).resolves.toEqual({ inSync: true, pending: false });
    await expect(store.status({ gateId: "premium-holder", chainRoot: "01".repeat(32) })).resolves.toEqual({ inSync: false, pending: false });
  });

  it("lets the caller refund quota for stages that settle an earlier issuance", () => {
    for (const stage of ["reconcile_pending", "pending_unresolved", "tree_diverged", "persist_pending"]) expect(new CredentialTreeIssueError(stage).beforePublication).toBe(true);
  });

  it("uses the root read inside the lock instead of the stale expectedRoot", async () => {
    const store = new InMemoryCredentialTreeStore();
    const publishRoot = vi.fn(async () => undefined);
    await expect(store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: "0c".padStart(64, "0"), expiresAt: expiry, expectedRoot: "01".repeat(32), readGateRoot: async () => zero, publishRoot })).resolves.toMatchObject({ leafIndex: expect.any(Number) });
    expect(publishRoot).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^[0-9a-f]{64}$/), zero);
  });

  it("reports a failing root reader as read_gate_root", async () => {
    const store = new InMemoryCredentialTreeStore();
    const publishRoot = vi.fn(async () => undefined);
    await expect(store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: "0e".padStart(64, "0"), expiresAt: expiry, expectedRoot: zero, readGateRoot: async () => { throw new Error("rpc down"); }, publishRoot })).rejects.toMatchObject({ stage: "read_gate_root", beforePublication: true });
    expect(publishRoot).not.toHaveBeenCalled();
  });

  it("publishes a new root before committing an issued witness and refreshes old paths", async () => {
    const store = new InMemoryCredentialTreeStore();
    let root = zero;
    const first = await store.issue({
      gateId: "premium-holder",
      epoch: 1,
      credentialCommitment: "01".padStart(64, "0"),
      expiresAt: expiry,
      expectedRoot: root,
      publishRoot: async (next) => { root = next; },
    });
    expect(first.credentialRoot).toBe(root);
    expect(first.merklePath).toHaveLength(16);
    expect(first.pathIsRight).toHaveLength(16);

    const second = await store.issue({
      gateId: "premium-holder",
      epoch: 1,
      credentialCommitment: "03".padStart(64, "0"),
      expiresAt: expiry,
      expectedRoot: root,
      publishRoot: async (next) => { root = next; },
    });
    expect(second.credentialRoot).toBe(root);
    expect(second.credentialRoot).not.toBe(first.credentialRoot);

    const refreshed = await store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: "01".padStart(64, "0"), expectedRoot: root });
    expect(refreshed).toMatchObject({ credentialRoot: root, leafNonce: first.leafNonce, revocationHash: first.revocationHash });
  });

  it("rejects a repeated commitment before publishing", async () => {
    const store = new InMemoryCredentialTreeStore();
    let root = zero;
    const input = { gateId: "premium-holder", epoch: 1, credentialCommitment: "0f".padStart(64, "0"), expiresAt: expiry };
    await store.issue({ ...input, expectedRoot: root, publishRoot: async (next) => { root = next; } });
    const publishRoot = vi.fn(async () => undefined);
    await expect(store.issue({ ...input, expectedRoot: root, publishRoot })).rejects.toMatchObject({ stage: "duplicate_commitment", beforePublication: false });
    expect(publishRoot).not.toHaveBeenCalled();
  });

  it("replaces a wallet's earlier credential in the same publication", async () => {
    const store = new InMemoryCredentialTreeStore();
    let root = zero;
    const publishRoot = vi.fn(async (next: string) => { root = next; });
    const issue = (commitment: string, holderDigest: string) => store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: commitment.padStart(64, "0"), expiresAt: expiry, expectedRoot: root, publishRoot, holderDigest });
    await issue("21", "h1");
    await issue("22", "h1");
    await issue("23", "h2");
    expect(publishRoot).toHaveBeenCalledTimes(3);
    const witness = (commitment: string) => store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: commitment.padStart(64, "0"), expectedRoot: root });
    await expect(witness("21")).resolves.toBeNull();
    await expect(witness("22")).resolves.toMatchObject({ credentialRoot: root });
    await expect(witness("23")).resolves.toMatchObject({ credentialRoot: root });
  });

  it("does not commit a leaf when publishing its root fails", async () => {
    const store = new InMemoryCredentialTreeStore();
    await expect(store.issue({
      gateId: "premium-holder",
      epoch: 1,
      credentialCommitment: "05".padStart(64, "0"),
      expiresAt: expiry,
      expectedRoot: zero,
      publishRoot: async () => { throw new Error("owner signature rejected"); },
    })).rejects.toThrow("owner signature rejected");
    await expect(store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: "05".padStart(64, "0"), expectedRoot: zero })).resolves.toBeNull();
  });

  it("rejects stale roots and expired credentials before mutating the tree", async () => {
    const store = new InMemoryCredentialTreeStore();
    await expect(store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: "07".padStart(64, "0"), expiresAt: expiry, expectedRoot: "01".repeat(32), publishRoot: async () => undefined })).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "load_tree", beforePublication: true });
    await expect(store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: "07".padStart(64, "0"), expiresAt: "2020-01-01T00:00:00.000Z", expectedRoot: zero, publishRoot: async () => undefined })).rejects.toMatchObject({ stage: "build_witness", beforePublication: true, reason: expect.stringContaining("future") });
    await expect(store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: "09".padStart(64, "0"), expectedRoot: zero })).resolves.toBeNull();

    const valid = await store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: "0a".padStart(64, "0"), expiresAt: expiry, expectedRoot: zero, publishRoot: async () => undefined });
    await expect(store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: "0a".padStart(64, "0"), expectedRoot: "01".repeat(32) })).resolves.toBeNull();
    expect(valid.credentialRoot).not.toBe("01".repeat(32));
  });

  it("treats an expired credential as absent instead of failing", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date("2026-12-01T00:00:00.000Z"));
      const store = new InMemoryCredentialTreeStore();
      const commitment = "0c".padStart(64, "0");
      const issued = await store.issue({ gateId: "premium-holder", epoch: 1, credentialCommitment: commitment, expiresAt: "2026-12-02T00:00:00.000Z", expectedRoot: zero, publishRoot: async () => undefined });
      vi.setSystemTime(new Date("2026-12-03T00:00:00.000Z"));
      await expect(store.witnessForCredential({ gateId: "premium-holder", credentialCommitment: commitment, expectedRoot: issued.credentialRoot })).resolves.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles right-hand Merkle paths and validates numeric leaf inputs", async () => {
    const witness = await merkleWitnessForLeaf(new Map([["0:0", "01".padStart(64, "0")]]), 1, "02".padStart(64, "0"));
    expect(witness.pathIsRight[0]).toBe(true);
    await expect(credentialLeaf({ credentialCommitment: zero, gateIdHash: zero, epoch: -1, credentialExpirySeconds: 1, leafNonce: zero, revocationHash: zero })).rejects.toThrow();
  });

  describe("revocation", () => {
    const field = (value: number) => String(value).padStart(64, "0");
    async function treeWithTwoCredentials() {
      const store = new InMemoryCredentialTreeStore();
      let root = zero;
      const publishRoot = async (next: string) => { root = next; };
      const issue = (commitment: string) => store.issue({ gateId: "gate", epoch: 1, credentialCommitment: commitment, expiresAt: expiry, expectedRoot: root, publishRoot });
      const revoked = await issue(field(1));
      await issue(field(2));
      return { store, revoked, root: () => root, publishRoot, revoke: () => store.revoke({ gateId: "gate", revocationHash: revoked.revocationHash, contractRoot: root, publishRoot }) };
    }

    it("blocks only the revoked credential, once, and keeps issuance working", async () => {
      const tree = await treeWithTwoCredentials();
      await expect(tree.revoke()).resolves.toBe("revoked");
      const witness = (credentialCommitment: string) => tree.store.witnessForCredential({ gateId: "gate", credentialCommitment, expectedRoot: tree.root() });
      await expect(witness(field(1))).resolves.toBeNull();
      await expect(witness(field(2))).resolves.toMatchObject({ credentialRoot: tree.root() });

      const rootAfterRevocation = tree.root();
      await expect(tree.revoke()).resolves.toBe("already_revoked");
      expect(tree.root()).toBe(rootAfterRevocation);
      await tree.store.issue({ gateId: "gate", epoch: 1, credentialCommitment: field(3), expiresAt: expiry, expectedRoot: tree.root(), publishRoot: tree.publishRoot });
      await expect(witness(field(1))).resolves.toBeNull();
    });

    it("finishes an interrupted revocation without publishing again", async () => {
      const tree = await treeWithTwoCredentials();
      let published = "";
      await expect(tree.store.revoke({ gateId: "gate", revocationHash: tree.revoked.revocationHash, contractRoot: tree.root(), publishRoot: async (next) => { published = next; throw new Error("connection lost after publishing"); } })).rejects.toThrow("connection lost");
      const publishRoot = async () => { throw new Error("must not publish twice"); };
      await expect(tree.store.revoke({ gateId: "gate", revocationHash: tree.revoked.revocationHash, contractRoot: published, publishRoot })).resolves.toBe("revoked");
    });

    it("refuses an unknown credential or a tree that does not match the contract", async () => {
      const tree = await treeWithTwoCredentials();
      await expect(tree.store.revoke({ gateId: "other", revocationHash: tree.revoked.revocationHash, contractRoot: tree.root(), publishRoot: tree.publishRoot })).resolves.toBe("not_found");
      await expect(tree.store.revoke({ gateId: "gate", revocationHash: tree.revoked.revocationHash, contractRoot: field(5), publishRoot: tree.publishRoot })).rejects.toThrow("out of sync");
      await expect(tree.store.revocationHashes("gate")).resolves.toHaveLength(2);
    });
  });
});
