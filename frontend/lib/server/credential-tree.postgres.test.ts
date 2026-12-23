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

type Row = Record<string, unknown>;
/** Answers the reserved connection like a database would. `rows` maps a query fragment to its result or failure. */
function database(rows: Array<[fragment: string, result: Row[] | Error]> = []) {
  connectionUnsafe.mockImplementation(async (query: string) => {
    for (const [fragment, result] of rows) if (query.includes(fragment)) return result instanceof Error ? Promise.reject(result) : result;
    if (query.includes("pg_try_advisory_lock")) return [{ locked: true }];
    if (query.startsWith("update veilpass.credential_tree_pending set rollback_sent_at")) return [{ "?column?": 1 }];
    return [];
  });
}
const queries = () => connectionUnsafe.mock.calls.map(([query]) => String(query));
/** The statements between the last `begin` and the `commit` that followed it. */
function lastTransaction(): Array<[string, unknown[]]> {
  const calls = connectionUnsafe.mock.calls.map(([query, params]) => [String(query), params as unknown[]] as [string, unknown[]]);
  const begin = calls.map(([query]) => query).lastIndexOf("begin");
  const end = calls.findIndex(([query], index) => index > begin && (query === "commit" || query === "rollback"));
  return calls.slice(begin + 1, end);
}
const pendingDeletes = () => queries().filter((query) => query.startsWith("delete from veilpass.credential_tree_pending"));

beforeEach(() => {
  vi.resetModules();
  vi.useRealTimers();
  api.pedersenHash.mockReset().mockImplementation(() => {
    const hash = new Uint8Array(32);
    hash[31] = 1;
    return { hash };
  });
  connectionUnsafe.mockReset();
  database();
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
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const witness = await store.issue(issueInput);

    expect(queries()[0]).toContain("pg_advisory_lock");
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();
    expect(witness.credentialRoot).toBe(`${"00".repeat(31)}01`);
    expect(witness.merklePath).toHaveLength(CREDENTIAL_TREE_DEPTH);
    expect(queries().at(-1)).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledOnce();

    // One statement for the leaf-to-root path. Writing nodes one by one took minutes against a remote database.
    const persisted = lastTransaction();
    expect(persisted.map(([query]) => query.slice(0, 50))).toEqual([
      expect.stringContaining("credential_tree_nodes"),
      expect.stringContaining("credential_merkle_credentials"),
      expect.stringContaining("delete from veilpass.credential_tree_pending"),
    ]);
    const nodeParams = persisted[0][1];
    const persistedNodes = Array.from({ length: CREDENTIAL_TREE_DEPTH + 1 }, (_, level) => ({ level: Number(nodeParams[1 + level * 3]), node_index: Number(nodeParams[2 + level * 3]), node_value: String(nodeParams[3 + level * 3]) }));
    expect(persistedNodes.map((node) => node.level)).toEqual(Array.from({ length: CREDENTIAL_TREE_DEPTH + 1 }, (_, level) => level));

    const values = persisted[1][1];
    const record = { commitment: values[0], epoch: values[2], expires_at: values[3], leaf_nonce: values[4], revocation_hash: values[5], leaf_index: values[6] };
    sql.unsafe.mockImplementation(async (query: string) => query.includes("select commitment") ? [record] : persistedNodes);
    await expect(store.witnessForCredential({ gateId: issueInput.gateId, credentialCommitment: issueInput.credentialCommitment, expectedRoot: witness.credentialRoot })).resolves.toMatchObject({
      credentialRoot: witness.credentialRoot,
      leafNonce: witness.leafNonce,
      revocationHash: witness.revocationHash,
    });
  });

  it("keeps every query under the gate lock on the reserved connection", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await store.issue(issueInput);
    database([["from veilpass.credential_tree_pending", [pendingRow({ new_root: one })]]]);
    await store.reconcile({ gateId: "premium-holder", chainRoot: one });
    // A lock holder that needed a second pool connection could deadlock against requests queued for the lock.
    expect(sql.unsafe).not.toHaveBeenCalled();
    expect(sql.begin).not.toHaveBeenCalled();
    expect(queries().filter((query) => query === "begin")).toHaveLength(2);
    expect(queries().filter((query) => query === "commit")).toHaveLength(2);
  });

  it("rejects a repeated commitment before publishing a root", async () => {
    database([["select 1 from veilpass.credential_merkle_credentials", [{ "?column?": 1 }]]]);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "duplicate_commitment", beforePublication: false });
    expect(issueInput.publishRoot).not.toHaveBeenCalled();
    expect(queries()).not.toContain("begin");
  });

  it("zeroes the wallet's earlier live leaf and stores the holder digest", async () => {
    const earlierLeaf = { level: 0, node_index: 7, node_value: `${"00".repeat(31)}01` };
    database([["where gate_id = $1 and holder_digest = $2", [{ leaf_index: 7 }, { leaf_index: 9 }]], ["from veilpass.credential_tree_nodes", [earlierLeaf]]]);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await store.issue({ ...issueInput, holderDigest: "h1" });
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();
    const persisted = lastTransaction();
    const nodeWrites = persisted.filter(([query]) => query.includes("credential_tree_nodes"));
    // Leaf 9 was already zeroed (revoked), so only the new leaf and leaf 7 are written.
    expect(nodeWrites).toHaveLength(2);
    expect(nodeWrites.map(([, params]) => params.slice(0, 4))).toContainEqual(["premium-holder", 0, 7, "00".repeat(32)]);
    expect(persisted.find(([query]) => query.includes("credential_merkle_credentials"))?.[1].at(-1)).toBe("h1");
    const pendingInsert = connectionUnsafe.mock.calls.find(([query]) => String(query).startsWith("insert into veilpass.credential_tree_pending"));
    // The replaced leaves travel with the pending record, so a recovered publication zeroes the same ones.
    expect((pendingInsert![1] as unknown[]).slice(-2)).toEqual(["h1", "{7}"]);
  });

  it("fails closed for unsynchronized trees and skips missing, expired, or root-mismatched witnesses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    database([["credential_tree_nodes", [{ level: CREDENTIAL_TREE_DEPTH, node_index: 0, node_value: `${"00".repeat(31)}03` }]]]);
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
    database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")]]);
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "persist_tree", reason: "database write failed" });
    expect(issueInput.publishRoot).toHaveBeenNthCalledWith(2, issueInput.expectedRoot, expect.stringMatching(/^[0-9a-f]{64}$/));
    expect(queries()).toContain("rollback");
    expect(queries().at(-1)).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledOnce();

    database();
    issueInput.publishRoot.mockReset().mockRejectedValueOnce(new Error("first publish failed"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root" });
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();

    database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")]]);
    issueInput.publishRoot.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("rollback failed"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "rollback_contract_root" });
  });

  it("does not roll back when the persist transaction committed after all", async () => {
    // The commit acknowledgement was lost, but the transaction deleted the pending row, so the tree holds the new root.
    database([["set rollback_sent_at", []]]);
    const answer = connectionUnsafe.getMockImplementation()!;
    connectionUnsafe.mockImplementation(async (query: string, params: unknown[]) => query === "commit" ? Promise.reject(new Error("connection reset")) : answer(query, params));
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_tree" });
    expect(issueInput.publishRoot).toHaveBeenCalledOnce();
  });

  it("reads the gate root while holding the lock", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const readGateRoot = vi.fn(async () => issueInput.expectedRoot);
    await expect(store.issue({ ...issueInput, expectedRoot: "01".repeat(32), readGateRoot })).resolves.toMatchObject({ credentialRoot: `${"00".repeat(31)}01` });
    expect(queries()[0]).toContain("pg_advisory_lock");
    expect(readGateRoot.mock.invocationCallOrder[0]).toBeGreaterThan(connectionUnsafe.mock.invocationCallOrder[0]);
    expect(issueInput.publishRoot).toHaveBeenCalledExactlyOnceWith(`${"00".repeat(31)}01`, issueInput.expectedRoot);
  });

  it("reports a failing root reader as read_gate_root without publishing", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const readGateRoot = vi.fn(async () => { throw new Error("rpc down"); });
    await expect(store.issue({ ...issueInput, readGateRoot })).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "read_gate_root", beforePublication: true });
    expect(issueInput.publishRoot).not.toHaveBeenCalled();
    expect(queries().at(-1)).toContain("pg_advisory_unlock");
  });

  it("reports connection and lock failures while always releasing acquired connections", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    sql.reserve.mockRejectedValueOnce("offline");
    await expect(store.issue(issueInput)).rejects.toMatchObject({ name: "CredentialTreeIssueError", stage: "reserve_connection", reason: "non_error_throw" });

    connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
    await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "acquire_gate_lock" });
    expect(sql.connection.release).toHaveBeenCalledOnce();
    expect(queries().filter((query) => query.includes("advisory_unlock"))).toHaveLength(0);
  });

  it("treats an advisory unlock failure as cleanup-only and still releases the connection", async () => {
    database([["pg_advisory_unlock", new Error("connection closed")]]);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    await expect(store.issue(issueInput)).resolves.toMatchObject({ credentialRoot: `${"00".repeat(31)}01` });
    expect(sql.connection.release).toHaveBeenCalledOnce();
  });

  it("revokes under the gate lock and leaves the published root in place when saving fails", async () => {
    const leaf = { level: 0, node_index: 0, node_value: `${"00".repeat(31)}02` };
    const top = { level: CREDENTIAL_TREE_DEPTH, node_index: 0, node_value: `${"00".repeat(31)}03` };
    database([["select leaf_index", [{ leaf_index: 0 }]], ["credential_tree_nodes", [leaf, top]]]);
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const publishRoot = vi.fn(async () => undefined);
    const input = { gateId: "premium-holder", revocationHash: `${"00".repeat(31)}07`, contractRoot: top.node_value, publishRoot };
    await expect(store.revoke(input)).resolves.toBe("revoked");
    expect(queries()[0]).toContain("pg_advisory_lock");
    expect(publishRoot).toHaveBeenCalledExactlyOnceWith(`${"00".repeat(31)}01`, top.node_value);
    expect(txUnsafe.mock.calls[0][1].slice(0, 4)).toEqual(["premium-holder", 0, 0, "00".repeat(32)]);

    publishRoot.mockClear();
    sql.begin.mockRejectedValueOnce(new Error("database write failed"));
    connectionUnsafe.mockImplementationOnce(async () => []);
    await expect(store.revoke(input)).rejects.toThrow("database write failed");
    expect(publishRoot).toHaveBeenCalledOnce();
    expect(queries().at(-1)).toContain("pg_advisory_unlock");
    expect(sql.connection.release).toHaveBeenCalledTimes(2);
  });

  it("settles an interrupted enrollment before it publishes a revocation", async () => {
    const root = `${"00".repeat(31)}03`;
    const pending = { base_root: root, new_root: `${"00".repeat(31)}04`, rollback_sent: false, past_grace: false };
    const top = { level: CREDENTIAL_TREE_DEPTH, node_index: 0, node_value: root };
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const store = new PostgresCredentialTreeStore("postgresql://pooled.invalid/db", "postgresql://direct.invalid/db");
    const publishRoot = vi.fn(async () => undefined);
    const input = { gateId: "premium-holder", revocationHash: `${"00".repeat(31)}07`, contractRoot: "00".repeat(32), readGateRoot: async () => root, publishRoot };
    database([["from veilpass.credential_tree_pending", [pending]], ["credential_tree_nodes", [top]], ["select leaf_index", [{ leaf_index: 0 }]]]);
    await expect(store.revoke(input)).rejects.toThrow("not resolved yet");
    await expect(store.revoke({ ...input, readGateRoot: async () => `${"00".repeat(31)}05` })).rejects.toThrow("neither side");
    expect(publishRoot).not.toHaveBeenCalled();
  });

  it("reports unknown and already revoked credentials without publishing", async () => {
    const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
    const publishRoot = vi.fn(async () => undefined);
    const input = { gateId: "premium-holder", revocationHash: `${"00".repeat(31)}07`, contractRoot: "00".repeat(32), publishRoot };
    connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
    await expect(store.revoke(input)).rejects.toThrow("lock unavailable");
    database([["pg_advisory_unlock", new Error("connection closed")]]);
    await expect(store.revoke(input)).resolves.toBe("not_found");
    database([["select leaf_index", [{ leaf_index: 0 }]]]);
    await expect(store.revoke(input)).resolves.toBe("already_revoked");
    expect(publishRoot).not.toHaveBeenCalled();
    sql.unsafe.mockResolvedValueOnce([{ revocation_hash: "aa" }]);
    await expect(store.revocationHashes("premium-holder")).resolves.toEqual(["aa"]);
  });

  describe("pending issuance", () => {
    const silenceLogs = () => vi.spyOn(console, "error").mockImplementation(() => undefined);
    const events = (log: ReturnType<typeof silenceLogs>) => log.mock.calls.map(([line]) => JSON.parse(String(line)) as Record<string, unknown>);
    const withPending = (row: Row, more: Array<[string, Row[] | Error]> = []) => database([...more, ["from veilpass.credential_tree_pending", [row]]]);

    it("saves the pending issuance before publishing and clears it in the persist transaction", async () => {
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await store.issue(issueInput);
      const index = connectionUnsafe.mock.calls.findIndex(([query]) => String(query).startsWith("insert into veilpass.credential_tree_pending"));
      expect(connectionUnsafe.mock.invocationCallOrder[index]).toBeLessThan(issueInput.publishRoot.mock.invocationCallOrder[0]);
      expect(connectionUnsafe.mock.calls[index][1]).toEqual(expect.arrayContaining(["premium-holder", emptyRoot, one, null, "{}"]));
      expect(lastTransaction().at(-1)?.[0]).toContain("delete from veilpass.credential_tree_pending");
      expect(pendingDeletes()).toHaveLength(1);
    });

    it("reports a failed pending save before anything is published", async () => {
      database([["insert into veilpass.credential_tree_pending", new Error("unique violation")]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_pending", beforePublication: true });
      expect(issueInput.publishRoot).not.toHaveBeenCalled();
    });

    it("keeps the pending row when the publication is unconfirmed", async () => {
      issueInput.publishRoot.mockRejectedValueOnce(Object.assign(new Error("not confirmed"), { name: "RootPublicationUnconfirmedError" }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root", beforePublication: false });
      expect(pendingDeletes()).toHaveLength(0);
      expect(queries()).not.toContain("begin");
    });

    it("drops the pending row when the publication is rejected", async () => {
      issueInput.publishRoot.mockRejectedValueOnce(new Error("Gate root changed before root publication"));
      database([["delete from veilpass.credential_tree_pending", new Error("offline")]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "publish_contract_root" });
      expect(pendingDeletes()).toHaveLength(1);
    });

    it("marks the rollback before sending it, drops the row once it is confirmed, and keeps it otherwise", async () => {
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")]]);
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_tree" });
      const mark = connectionUnsafe.mock.calls.findIndex(([query]) => String(query).includes("set rollback_sent_at = now()"));
      expect(connectionUnsafe.mock.invocationCallOrder[mark]).toBeLessThan(issueInput.publishRoot.mock.invocationCallOrder[1]);
      expect(pendingDeletes()).toHaveLength(1);

      connectionUnsafe.mockClear();
      issueInput.publishRoot.mockReset().mockResolvedValueOnce(undefined).mockRejectedValueOnce(Object.assign(new Error("not confirmed"), { name: "RootPublicationUnconfirmedError" }));
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "rollback_contract_root" });
      expect(pendingDeletes()).toHaveLength(0);
    });

    it("survives a lost connection during the database rollback and a failed cleanup after the chain rollback", async () => {
      database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")], ["delete from veilpass.credential_tree_pending", new Error("offline")]]);
      const answer = connectionUnsafe.getMockImplementation()!;
      connectionUnsafe.mockImplementation(async (query: string, params: unknown[]) => query === "rollback" ? Promise.reject(new Error("connection lost")) : answer(query, params));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_tree", reason: "database write failed" });
      expect(issueInput.publishRoot).toHaveBeenCalledTimes(2);
      expect(pendingDeletes()).toHaveLength(1);
    });

    it("does not send a rollback it could not record", async () => {
      database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")], ["set rollback_sent_at", new Error("connection lost")]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "rollback_contract_root" });
      // The chain keeps the new root and the pending row, which the next lock holder commits.
      expect(issueInput.publishRoot).toHaveBeenCalledOnce();
      expect(pendingDeletes()).toHaveLength(0);
    });

    it("commits a pending issuance when the chain root equals its new root, replaced leaves included", async () => {
      const log = silenceLogs();
      const row = pendingRow();
      withPending(row);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      const readGateRoot = vi.fn(async () => one);
      await expect(store.issue({ ...issueInput, readGateRoot })).resolves.toMatchObject({ credentialRoot: one });
      const begin = queries().indexOf("begin");
      const recovery = connectionUnsafe.mock.calls.slice(begin + 1, begin + 6).map(([query, params]) => [String(query), params as unknown[]] as const);
      expect(recovery[0][0]).toContain("credential_tree_nodes");
      // The replaced leaf 3 is written as zero in the same transaction.
      expect(recovery[1][1].slice(0, 4)).toEqual(["premium-holder", 0, 3, emptyRoot]);
      expect(recovery[2][0]).toContain("credential_merkle_credentials");
      expect(recovery[2][1]).toEqual([row.commitment, "premium-holder", 1, row.expires_at, "nonce", "revocation", 5, one, "h1"]);
      expect(recovery[3][0]).toContain("delete from veilpass.credential_tree_pending");
      expect(recovery[4][0]).toBe("commit");
      expect(events(log)).toContainEqual({ event: "credential_tree_reconciled", gateId: "premium-holder", action: "committed", newRoot: one, baseRoot: emptyRoot });
      expect(issueInput.publishRoot).toHaveBeenCalledExactlyOnceWith(one, one);
    });

    it("waits while a sent rollback could still land, and commits once its time bounds have passed", async () => {
      silenceLogs();
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      // A late rollback would still find its expected root (the new root) live, so only the grace period protects the commit.
      withPending(pendingRow({ rollback_sent: true, past_grace: false }));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("waiting");
      expect(queries()).not.toContain("begin");
      withPending(pendingRow({ rollback_sent: true, past_grace: true }));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("committed");
      const select = connectionUnsafe.mock.calls.find(([query]) => String(query).includes("from veilpass.credential_tree_pending"));
      expect(String(select?.[0])).toContain("coalesce(rollback_sent_at, created_at)");
    });

    it("sends the rollback with the published root as its expected root, so the contract refuses it once the chain moves on", async () => {
      database([["insert into veilpass.credential_merkle_credentials", new Error("database write failed")]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue(issueInput)).rejects.toMatchObject({ stage: "persist_tree" });
      const [[publishedRoot, base], [rollbackRoot, rollbackExpected]] = issueInput.publishRoot.mock.calls as unknown as Array<[string, string]>;
      expect([rollbackRoot, rollbackExpected]).toEqual([base, publishedRoot]);
    });

    it("refuses to commit when the stored tree cannot rebuild the published root", async () => {
      const log = silenceLogs();
      withPending(pendingRow({ new_root: `${"00".repeat(31)}02` }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue({ ...issueInput, readGateRoot: async () => `${"00".repeat(31)}02` })).rejects.toMatchObject({ stage: "tree_diverged", beforePublication: true });
      expect(queries()).not.toContain("begin");
      expect(events(log).map(({ event }) => event)).toEqual(["credential_tree_diverged"]);
    });

    it("discards a stale pending issuance whose root never landed", async () => {
      const log = silenceLogs();
      withPending(pendingRow({ past_grace: true }));
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await store.issue(issueInput);
      expect(connectionUnsafe.mock.calls.find(([query]) => String(query).startsWith("delete from veilpass.credential_tree_pending"))).toEqual(["delete from veilpass.credential_tree_pending where gate_id = $1", ["premium-holder"]]);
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
      expect(queries()).not.toContain("begin");
      expect(issueInput.publishRoot).not.toHaveBeenCalled();
    });

    it("logs an out-of-sync tree that has no pending issuance", async () => {
      const log = silenceLogs();
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.issue({ ...issueInput, readGateRoot: async () => one })).rejects.toMatchObject({ stage: "load_tree" });
      expect(events(log)).toEqual([{ event: "credential_tree_out_of_sync", gateId: "premium-holder", chainRoot: one, dbRoot: emptyRoot }]);
    });

    it("reconciles without waiting for the gate lock and reports the outcome without throwing", async () => {
      silenceLogs();
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("in_sync");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("diverged");
      expect(queries()).not.toContain("select pg_advisory_lock(hashtext($1))");

      withPending(pendingRow());
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("waiting");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("committed");
      expect(queries()[0]).toContain("pg_try_advisory_lock");
      expect(queries().at(-1)).toContain("pg_advisory_unlock");
      expect(sql.connection.release).toHaveBeenCalledTimes(4);

      withPending(pendingRow({ past_grace: true }));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("discarded");

      connectionUnsafe.mockRejectedValueOnce(new Error("lock unavailable"));
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).rejects.toThrow("lock unavailable");
      expect(sql.connection.release).toHaveBeenCalledTimes(6);
    });

    it("still releases the connection when the unlock after a reconcile fails", async () => {
      database([["pg_advisory_unlock", new Error("connection closed")]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("in_sync");
      expect(sql.connection.release).toHaveBeenCalledOnce();
    });

    it("answers busy at once when another session holds the gate lock", async () => {
      database([["pg_try_advisory_lock", [{ locked: false }]]]);
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("busy");
      expect(queries()).toEqual(["select pg_try_advisory_lock(hashtext($1)) as locked"]);
      expect(sql.connection.release).toHaveBeenCalledOnce();
    });

    it("shares one in-flight reconcile per gate", async () => {
      let unblock!: () => void;
      const blocked = new Promise<void>((resolve) => { unblock = resolve; });
      database();
      const answer = connectionUnsafe.getMockImplementation()!;
      connectionUnsafe.mockImplementation(async (query: string, params: unknown[]) => {
        if (query.includes("pg_try_advisory_lock")) await blocked;
        return answer(query, params);
      });
      const store = new PostgresCredentialTreeStore("postgresql://test.invalid/db");
      const first = store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot });
      const second = store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot });
      // A caller with another root cannot reuse the answer, and the lock is taken anyway.
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: one })).resolves.toBe("busy");
      unblock();
      await expect(Promise.all([first, second])).resolves.toEqual(["in_sync", "in_sync"]);
      expect(sql.reserve).toHaveBeenCalledOnce();
      await expect(store.reconcile({ gateId: "premium-holder", chainRoot: emptyRoot })).resolves.toBe("in_sync");
      expect(sql.reserve).toHaveBeenCalledTimes(2);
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

const one = `${"00".repeat(31)}01`;
const emptyRoot = "00".repeat(32);
function pendingRow(overrides: Row = {}): Row {
  return {
    base_root: emptyRoot, new_root: one, leaf_index: 5, leaf: `${"00".repeat(31)}09`, commitment: `${"00".repeat(31)}0a`, epoch: 1,
    expires_at: new Date("2030-01-01T00:00:00.000Z"), leaf_nonce: "nonce", revocation_hash: "revocation", holder_digest: "h1", replaced_leaf_indexes: [3], rollback_sent: false, past_grace: false, ...overrides,
  };
}
