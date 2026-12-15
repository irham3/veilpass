import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { api, connectionUnsafe, sql, txUnsafe } = vi.hoisted(() => {
  const api = { pedersenHash: vi.fn() };
  const connectionUnsafe = vi.fn();
  const txUnsafe = vi.fn();
  const connection = { unsafe: connectionUnsafe, release: vi.fn() };
  const sql = Object.assign(vi.fn(), {
    begin: vi.fn(),
    reserve: vi.fn(async () => connection),
    unsafe: vi.fn(),
    connection,
  });
  return { api, connectionUnsafe, sql, txUnsafe };
});
vi.mock("postgres", () => ({ default: vi.fn(() => sql) }));
vi.mock("@aztec/bb.js", () => ({ BarretenbergSync: { new: vi.fn(async () => api) } }));

import { CREDENTIAL_TREE_DEPTH, PENDING_DISCARD_GRACE_MS, PostgresCredentialTreeStore } from "./credential-tree";

const issueInput = {
  gateId: "premium-holder",
  epoch: 1,
  credentialCommitment: `${"00".repeat(31)}01`,
  expiresAt: "2030-01-01T00:00:00.000Z",
  expectedRoot: "00".repeat(32),
  publishRoot: vi.fn(async () => undefined),
};

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  api.pedersenHash.mockReset().mockImplementation(() => {
    const hash = new Uint8Array(32);
    hash[31] = 1;
    return { hash };
  });
  connectionUnsafe.mockReset().mockResolvedValue([]);
  txUnsafe.mockReset().mockResolvedValue([]);
  sql.mockReset().mockResolvedValue([]);
  sql.reserve.mockReset().mockResolvedValue(sql.connection);
  sql.connection.release.mockReset();
  sql.begin.mockReset().mockImplementation(async (callback: (tx: { unsafe: typeof txUnsafe }) => Promise<unknown>) => callback({ unsafe: txUnsafe }));
  sql.unsafe.mockReset().mockResolvedValue([]);
  issueInput.publishRoot.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  vi.useRealTimers();
});

describe("PostgreSQL credential Merkle tree", () => {
  it("locks a gate, publishes before persisting, returns the witness, and reloads it", async () => {
    const persistedNodes: Array<{ level: number; node_index: number; node_value: string }> = [];
    txUnsafe.mockImplementation(async (query: string, params: unknown[]) => {
      if (query.includes("credential_tree_nodes")) {
        for (let at = 1; at < params.length; at += 3) persistedNodes.push({ level: Number(params[at]), node_index: Number(params[at + 1]), node_value: String(params[at + 2]) });
      }
      return [];
    });
    sql.unsafe.mockImplementation(async (query: string) => query.includes("credential_tree_nodes") ? persistedNodes : []);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const witness = await store.issue(issueInput);

    expect(connectionUnsafe.mock.calls[0][0]).toContain("pg_advisory_lock");
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();
    expect(witness.credentialRoot).toBe(`${"00".repeat(31)}01`);
    expect(witness.merklePath).toHaveLength(CREDENTIAL_TREE_DEPTH);
    expect(sql.begin).toHaveBeenCalledOnce();
    expect(txUnsafe.mock.calls.at(-2)?.[0]).toContain("credential_merkle_credentials");
    expect(connectionUnsafe.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledOnce();

    // One statement for the leaf-to-root path. Writing nodes one by one took minutes against a remote database.
    expect(txUnsafe).toHaveBeenCalledTimes(3);
    expect(persistedNodes.map((node) => node.level)).toEqual(Array.from({ length: CREDENTIAL_TREE_DEPTH + 1 }, (_, level) => level));

    const [credentialInsert] = txUnsafe.mock.calls.at(-2)!;
    const values = txUnsafe.mock.calls.at(-2)![1] as unknown[];
    const record = { commitment: values[0], epoch: values[2], expires_at: values[3], leaf_nonce: values[4], revocation_hash: values[5], leaf_index: values[6] };
    sql.unsafe.mockImplementation(async (query: string) => query.includes("select commitment") ? [record] : persistedNodes);
    await expect(store.witnessForCredential({ gateId: issueInput.gateId, credentialCommitment: issueInput.credentialCommitment, expectedRoot: witness.credentialRoot })).resolves.toMatchObject({
      credentialRoot: witness.credentialRoot,
      leafNonce: witness.leafNonce,
      revocationHash: witness.revocationHash,
    });
    expect(String(credentialInsert)).toContain("credential_merkle_credentials");
  });

  it("rejects a repeated commitment before publishing a root", async () => {
    connectionUnsafe.mockImplementation(async (query: string) => query.startsWith("select 1") ? [{ "?column?": 1 }] : []);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "duplicate_commitment", beforePublication: false });
    expect(issueInput.publishRoot).not.toHaveBeenCalled();
    expect(sql.begin).not.toHaveBeenCalled();
  });

  it("zeroes the wallet's earlier live leaf and stores the holder digest", async () => {
    const earlierLeaf = { level: 0, node_index: 7, node_value: `${"00".repeat(31)}01` };
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("from veilpass.credential_merkle_credentials where gate_id = $1 and holder_digest") ? [{ leaf_index: 7 }, { leaf_index: 9 }] : query.includes("credential_tree_nodes") ? [earlierLeaf] : []);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await store.issue({ ...issueInput, holderDigest: "h1" });
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();
    const nodeWrites = txUnsafe.mock.calls.filter(([query]) => String(query).includes("credential_tree_nodes"));
    // Leaf 9 was already zeroed (revoked), so only the new leaf and leaf 7 are written.
    expect(nodeWrites).toHaveLength(2);
    expect(nodeWrites.map(([, params]) => (params as unknown[]).slice(0, 4))).toContainEqual(["premium-holder", 0, 7, "00".repeat(32)]);
    expect((txUnsafe.mock.calls.at(-2)![1] as unknown[]).at(-1)).toBe("h1");
    const pendingInsert = sql.unsafe.mock.calls.find(([query]) => String(query).startsWith("insert into veilpass.credential_tree_pending"));
    // The replaced leaves travel with the pending record, so a recovered publication zeroes the same ones.
    expect((pendingInsert![1] as unknown[]).slice(-2)).toEqual(["h1", "{7}"]);
  });

  it("fails closed for unsynchronized trees and skips missing, expired, or root-mismatched witnesses", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("credential_tree_nodes") ? [{ level: CREDENTIAL_TREE_DEPTH, node_index: 0, node_value: `${"00".repeat(31)}03` }] : []);
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "load_tree" });

    sql.unsafe.mockResolvedValueOnce([]);
    await expect(store.witnessForCredential({ gateId: issueInput.gateId, credentialCommitment: issueInput.credentialCommitment, expectedRoot: issueInput.expectedRoot })).resolves.toBeNull();
    sql.unsafe.mockResolvedValueOnce([{ commitment: issueInput.credentialCommitment, epoch: 1, expires_at: new Date(0), leaf_nonce: `${"00".repeat(31)}03`, revocation_hash: `${"00".repeat(31)}04`, leaf_index: 0 }]);
    await expect(store.witnessForCredential({ gateId: issueInput.gateId, credentialCommitment: issueInput.credentialCommitment, expectedRoot: issueInput.expectedRoot })).resolves.toBeNull();
    sql.unsafe.mockResolvedValueOnce([{ commitment: issueInput.credentialCommitment, epoch: 1, expires_at: new Date("2030-01-01"), leaf_nonce: `${"00".repeat(31)}03`, revocation_hash: `${"00".repeat(31)}04`, leaf_index: 0 }]).mockResolvedValueOnce([]);
    await expect(store.witnessForCredential({ gateId: issueInput.gateId, credentialCommitment: issueInput.credentialCommitment, expectedRoot: `${"00".repeat(31)}02` })).resolves.toBeNull();
  });

  it("compensates a published root on persistence failure and reports rollback failure", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    sql.begin.mockRejectedValueOnce(new Error("database write failed"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "persist_tree", reason: "database write failed" });
    expect(issueInput.publishRoot).toHaveBeenNthCalledWith(2, issueInput.expectedRoot, expect.stringMatching(/^[0-9a-f]{64}$/));
    expect(connectionUnsafe.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledOnce();

    issueInput.publishRoot.mockReset().mockRejectedValueOnce(new Error("first publish failed"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root" });
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();

    sql.begin.mockRejectedValueOnce(new Error("database write failed"));
    issueInput.publishRoot.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("rollback failed"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "rollback_contract_root" });
  });

  it("reads the gate root while holding the lock", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const readGateRoot = vi.fn(async () => issueInput.expectedRoot);
    await expect(store.issue({ ...issueInput, expectedRoot: "01".repeat(32), readGateRoot })).resolves.toMatchObject({ credentialRoot: `${"00".repeat(31)}01` });
    expect(connectionUnsafe.mock.calls[0][0]).toContain("pg_advisory_lock");
    expect(readGateRoot.mock.invocationCallOrder[0]).toBeGreaterThan(connectionUnsafe.mock.invocationCallOrder[0]);
    expect(issueInput.publishRoot).toHaveBeenCalledExactlyOnceWith(`${"00".repeat(31)}01`, issueInput.expectedRoot);
  });

  it("reports a failing root reader as read_gate_root without publishing", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const readGateRoot = vi.fn(async () => { throw new Error("rpc down"); });
    await expect(store.issue({ ...issueInput, readGateRoot })).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "read_gate_root", beforePublication: true });
    expect(issueInput.publishRoot).not.toHaveBeenCalled();
    expect(connectionUnsafe.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock");
  });

  it("reports connection and lock failures while always releasing acquired connections", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    sql.reserve.mockRejectedValueOnce("offline");
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "reserve_connection", reason: "non_error_throw" });

    connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "acquire_gate_lock" });
    expect(sql.connection.release).toHaveBeenCalledOnce();
    expect(connectionUnsafe.mock.calls.filter(([query]) => String(query).includes("advisory_unlock"))).toHaveLength(0);
  });

  it("treats an advisory unlock failure as cleanup-only and still releases the connection", async () => {
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("pg_advisory_unlock") ? Promise.reject(new Error("connection closed")) : []);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await expect(store.issue(issueInput)).resolves.toMatchObject({ credentialRoot: `${"00".repeat(31)}01` });
    expect(sql.connection.release).toHaveBeenCalledOnce();
  });

  it("revokes under the gate lock and leaves the published root in place when saving fails", async () => {
    const leaf = { level: 0, node_index: 0, node_value: `${"00".repeat(31)}02` };
    const top = { level: CREDENTIAL_TREE_DEPTH, node_index: 0, node_value: `${"00".repeat(31)}03` };
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("select leaf_index") ? [{ leaf_index: 0 }] : query.includes("credential_tree_nodes") ? [leaf, top] : []);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const publishRoot = vi.fn(async () => undefined);
    const input = { gateId: "premium-holder", revocationHash: `${"00".repeat(31)}07`, contractRoot: top.node_value, publishRoot };
    await expect(store.revoke(input)).resolves.toBe("revoked");
    expect(connectionUnsafe.mock.calls[0][0]).toContain("pg_advisory_lock");
    expect(publishRoot).toHaveBeenCalledExactlyOnceWith(`${"00".repeat(31)}01`, top.node_value);
    expect(txUnsafe.mock.calls[0][1].slice(0, 4)).toEqual(["premium-holder", 0, 0, "00".repeat(32)]);

    publishRoot.mockClear();
    sql.begin.mockRejectedValueOnce(new Error("database write failed"));
    connectionUnsafe.mockImplementationOnce(async () => []);
    await expect(store.revoke(input)).rejects.toThrow("database write failed");
    expect(publishRoot).toHaveBeenCalledOnce();
    expect(connectionUnsafe.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledTimes(2);
  });

  it("reports unknown and already revoked credentials without publishing", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const publishRoot = vi.fn(async () => undefined);
    const input = { gateId: "premium-holder", revocationHash: `${"00".repeat(31)}07`, contractRoot: "00".repeat(32), publishRoot };
    connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
    await expect(store.revoke(input)).rejects.toThrow("lock unavailable");
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("pg_advisory_unlock") ? Promise.reject(new Error("connection closed")) : []);
    await expect(store.revoke(input)).resolves.toBe("not_found");
    connectionUnsafe.mockImplementation(async (query: string) => query.includes("select leaf_index") ? [{ leaf_index: 0 }] : []);
    await expect(store.revoke(input)).resolves.toBe("already_revoked");
    expect(publishRoot).not.toHaveBeenCalled();
    sql.unsafe.mockResolvedValueOnce([{ revocation_hash: "aa" }]);
    await expect(store.revocationHashes("premium-holder")).resolves.toEqual(["aa"]);
  });

  describe("pending issuance", () => {
    const one = `${"00".repeat(31)}01`;
    const emptyRoot = "00".repeat(32);
    const pendingRow = (overrides: Record<string, unknown> = {}) => ({
      base_root: emptyRoot, new_root: one, leaf_index: 5, leaf: `${"00".repeat(31)}09`, commitment: `${"00".repeat(31)}0a`, epoch: 1,
      expires_at: new Date("2030-01-01T00:00:00.000Z"), leaf_nonce: "nonce", revocation_hash: "revocation", holder_digest: "h1", replaced_leaf_indexes: [3], past_grace: false, ...overrides,
    });
    const withPending = (row: ReturnType<typeof pendingRow>) => connectionUnsafe.mockImplementation(async (query: string) => query.includes("from veilpass.credential_tree_pending") ? [row] : []);
    const pendingDeletes = () => [...sql.unsafe.mock.calls, ...txUnsafe.mock.calls, ...connectionUnsafe.mock.calls].filter(([query]) => String(query).startsWith("delete from veilpass.credential_tree_pending"));
    const silenceLogs = () => vi.spyOn(console, "error").mockImplementation(() => undefined);
    const events = (log: ReturnType<typeof silenceLogs>) => log.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);

    it("saves the pending issuance before publishing and clears it in the persist transaction", async () => {
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await store.issue(issueInput);
      const index = sql.unsafe.mock.calls.findIndex(([query]) => String(query).startsWith("insert into veilpass.credential_tree_pending"));
      expect(sql.unsafe.mock.invocationCallOrder[index]).toBeLessThan(issueInput.publishRoot.mock.invocationCallOrder[0]);
      expect(sql.unsafe.mock.calls[index][1]).toEqual(expect.arrayContaining(["premium-holder", emptyRoot, one, null, "{}"]));
      expect(txUnsafe.mock.calls.at(-1)?.[0]).toContain("delete from veilpass.credential_tree_pending");
      expect(pendingDeletes()).toHaveLength(1);
    });

    it("reports a failed pending save before anything is published", async () => {
      sql.unsafe.mockImplementation(async (query: string) => query.startsWith("insert into veilpass.credential_tree_pending") ? Promise.reject(new Error("unique violation")) : []);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_pending", beforePublication: true });
      expect(issueInput.publishRoot).not.toHaveBeenCalled();
    });

    it("keeps the pending row when the publication is unconfirmed", async () => {
      issueInput.publishRoot.mockRejectedValueOnce(Object.assign(new Error("not confirmed"), { name: "RootPublicationUnconfirmedError" }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root", beforePublication: false });
      expect(pendingDeletes()).toHaveLength(0);
      expect(sql.begin).not.toHaveBeenCalled();
    });

    it("drops the pending row when the publication is rejected", async () => {
      issueInput.publishRoot.mockRejectedValueOnce(new Error("Gate root changed before root publication"));
      sql.unsafe.mockImplementation(async (query: string) => query.startsWith("delete") ? Promise.reject(new Error("offline")) : []);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root" });
      expect(pendingDeletes()).toHaveLength(1);
    });

    it("drops the pending row after a successful rollback and keeps it when the rollback fails", async () => {
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      sql.begin.mockRejectedValueOnce(new Error("database write failed"));
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_tree" });
      expect(pendingDeletes()).toHaveLength(1);

      sql.unsafe.mockClear();
      sql.begin.mockRejectedValueOnce(new Error("database write failed"));
      issueInput.publishRoot.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("rollback failed"));
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "rollback_contract_root" });
      expect(pendingDeletes()).toHaveLength(0);
    });

    it("commits a pending issuance when the chain root equals its new root, replaced leaves included", async () => {
      const log = silenceLogs();
      const row = pendingRow();
      withPending(row);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      const readGateRoot = vi.fn(async () => one);
      await expect(store.issue({ ...issueInput, readGateRoot })).resolves.toMatchObject({ credentialRoot: one });
      expect(sql.begin).toHaveBeenCalledTimes(2);
      const recovery = txUnsafe.mock.calls.slice(0, 4).map(([query, params]) => [String(query).slice(0, 60), params]);
      expect(recovery[0][0]).toContain("credential_tree_nodes");
      // The replaced leaf 3 is written as zero in the same transaction.
      expect((recovery[1][1] as unknown[]).slice(0, 4)).toEqual(["premium-holder", 0, 3, emptyRoot]);
      expect(recovery[2][0]).toContain("credential_merkle_credentials");
      expect(recovery[2][1]).toEqual([row.commitment, "premium-holder", 1, row.expires_at, "nonce", "revocation", 5, one, "h1"]);
      expect(recovery[3][0]).toContain("delete from veilpass.credential_tree_pending");
      expect(events(log)).toContainEqual({ event: "credential_tree_reconciled", gateId: "premium-holder", action: "committed", newRoot: one, baseRoot: emptyRoot });
      expect(issueInput.publishRoot).toHaveBeenCalledExactlyOnceWith(one, one);
    });

    it("refuses to commit when the stored tree cannot rebuild the published root", async () => {
      const log = silenceLogs();
      withPending(pendingRow({ new_root: `${"00".repeat(31)}02` }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue({ ...issueInput, readGateRoot: async () => `${"00".repeat(31)}02` })).rejects.toMatchObject({ stage: "tree_diverged", beforePublication: true });
      expect(sql.begin).not.toHaveBeenCalled();
      expect(events(log).map(({ event }) => event)).toEqual(["credential_tree_diverged"]);
    });

    it("discards a stale pending issuance whose root never landed", async () => {
      const log = silenceLogs();
      withPending(pendingRow({ past_grace: true }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await store.issue(issueInput);
      expect(pendingDeletes()[0]).toEqual(["delete from veilpass.credential_tree_pending where gate_id = $1", ["premium-holder"]]);
      expect(connectionUnsafe.mock.calls.find(([query]) => String(query).includes("from veilpass.credential_tree_pending"))?.[1]).toEqual(["premium-holder", PENDING_DISCARD_GRACE_MS]);
      expect(events(log)).toContainEqual(expect.objectContaining({ event: "credential_tree_reconciled", action: "discarded" }));
      expect(issueInput.publishRoot).toHaveBeenCalledOnce();
    });

    it("waits when a recent pending issuance's root has not landed", async () => {
      withPending(pendingRow());
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "pending_unresolved", beforePublication: true });
      expect(issueInput.publishRoot).not.toHaveBeenCalled();
      expect(pendingDeletes()).toHaveLength(0);
    });

    it("refuses to touch a diverged tree", async () => {
      const log = silenceLogs();
      withPending(pendingRow());
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue({ ...issueInput, readGateRoot: async () => "07".repeat(32) })).rejects.toMatchObject({ stage: "tree_diverged" });
      expect(events(log).map(({ event }) => event)).toEqual(["credential_tree_diverged"]);
      expect(pendingDeletes()).toHaveLength(0);
      expect(sql.begin).not.toHaveBeenCalled();
      expect(issueInput.publishRoot).not.toHaveBeenCalled();
    });

    it("logs an out-of-sync tree that has no pending issuance", async () => {
      const log = silenceLogs();
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue({ ...issueInput, readGateRoot: async () => one })).rejects.toMatchObject({ stage: "load_tree" });
      expect(events(log)).toEqual([{ event: "credential_tree_out_of_sync", gateId: "premium-holder", chainRoot: one, dbRoot: emptyRoot }]);
    });

    it("reconciles under the gate lock and reports the outcome without throwing", async () => {
      silenceLogs();
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("in_sync");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("diverged");

      withPending(pendingRow());
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("waiting");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("committed");
      expect(connectionUnsafe.mock.calls[0][0]).toContain("pg_advisory_lock");
      expect(connectionUnsafe.mock.calls.at(-1)?.[0]).toContain("pg_advisory_unlock");
      expect(sql.connection.release).toHaveBeenCalledTimes(4);

      withPending(pendingRow({ past_grace: true }));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("discarded");

      connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).rejects.toThrow("lock unavailable");
      expect(sql.connection.release).toHaveBeenCalledTimes(6);
    });

    it("reports tree status without locking", async () => {
      sql.unsafe.mockImplementation(async (query: string) => query.includes("credential_tree_pending") ? [{ "?column?": 1 }] : []);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.status({ gateId: "premium-holder", chainRoot: one })).resolves.toEqual({ inSync: false, pending: true });
      sql.unsafe.mockResolvedValue([]);
      await expect(store.status({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toEqual({ inSync: true, pending: false });
      expect(sql.reserve).not.toHaveBeenCalled();
    });
  });
});
