import "server-only";

import { randomBytes } from "node:crypto";
import { BarretenbergSync } from "@aztec/bb.js";
import postgres from "postgres";

import { canonicalFieldHex, fieldHexFromBytes, randomFieldHex } from "@/packages/shared/src/field";

export const CREDENTIAL_TREE_DEPTH = 16;
const ZERO_FIELD = "00".repeat(32);

export type MerkleWitness = {
  credentialRoot: string;
  leafIndex: number;
  leafNonce: string;
  merklePath: string[];
  pathIsRight: boolean[];
  revocationHash: string;
};

export type CredentialTreeIssueInput = {
  gateId: string;
  epoch: number;
  credentialCommitment: string;
  expiresAt: string;
  expectedRoot: string;
  /**
   * Reads the gate root from the chain. When present, `issue()` calls it while holding the gate lock and
   * uses the result instead of `expectedRoot`, so a request that waited for the lock never compares against
   * a root another enrollment has already replaced. `expectedRoot` stays as the fallback for callers
   * that have no reader.
   */
  readGateRoot?: () => Promise<string>;
  /** Publish exactly this proposed root before the issuer makes it usable. */
  publishRoot: (newRoot: string, currentRoot: string) => Promise<void>;
  /** Keyed digest of the wallet. The wallet's earlier live leaves in this gate are zeroed in the same publication. */
  holderDigest?: string;
};

/** Stages that run before the root is sent to the chain: nothing was published, so the caller may give back quota. */
const BEFORE_PUBLICATION_STAGES: ReadonlySet<string> = new Set(["reserve_connection", "acquire_gate_lock", "read_gate_root", "reconcile_pending", "pending_unresolved", "tree_diverged", "load_tree", "build_witness", "persist_pending"]);

/**
 * A transaction sent by a process that then died can still land until its time bounds expire. Do not
 * discard a pending issuance sooner. The root publisher keeps preparation plus time bounds under this.
 */
export const PENDING_DISCARD_GRACE_MS = 5 * 60_000;

export type ReconcileOutcome = "in_sync" | "committed" | "discarded" | "waiting" | "diverged" | "busy";
export type TreeStatus = { inSync: boolean; pending: boolean };

/** A safe, server-log-only marker for the exact durable issuance step that failed. */
export class CredentialTreeIssueError extends Error {
  /** True only when no root was sent to the chain, so the failure cannot have changed the gate. */
  readonly beforePublication: boolean;
  constructor(readonly stage: string, readonly reason?: string) {
    super(`Credential tree issuance failed at ${stage}`);
    this.name = "CredentialTreeIssueError";
    this.beforePublication = BEFORE_PUBLICATION_STAGES.has(stage);
  }
}

function issueError(stage: string, error: unknown): CredentialTreeIssueError {
  return new CredentialTreeIssueError(stage, error instanceof Error ? error.message.slice(0, 500) : "non_error_throw");
}

export type CredentialRevokeInput = {
  gateId: string;
  revocationHash: string;
  /** The root the contract holds now. */
  contractRoot: string;
  /** Reads that root again once the gate lock is held. */
  readGateRoot?: () => Promise<string>;
  publishRoot: (newRoot: string, currentRoot: string) => Promise<void>;
};
export type CredentialRevokeResult = "revoked" | "already_revoked" | "not_found";

export interface CredentialTreeStoreLike {
  issue(input: CredentialTreeIssueInput): Promise<MerkleWitness>;
  /** Replaces the credential's leaf with zero and publishes the new root, so no proof can be made from it again. */
  revoke(input: CredentialRevokeInput): Promise<CredentialRevokeResult>;
  revocationHashes(gateId: string): Promise<string[]>;
  witnessForCredential(input: { gateId: string; credentialCommitment: string; expectedRoot: string }): Promise<MerkleWitness | null>;
  /** Finishes or discards an interrupted issuance for the gate. Only tries the gate lock: "busy" means an enrollment or another reconcile holds it. */
  reconcile(input: { gateId: string; chainRoot: string }): Promise<ReconcileOutcome>;
  /** Compares the stored tree root with the chain root. No side effects. Used by the token-protected health detail. */
  status(input: { gateId: string; chainRoot: string }): Promise<TreeStatus>;
}

type NodeMap = Map<string, string>;
type CredentialRecord = MerkleWitness & { credentialCommitment: string; expiresAt: string; epoch: number; holderDigest?: string };

let pedersenPromise: Promise<BarretenbergSync> | undefined;
async function getPedersen(): Promise<BarretenbergSync> {
  pedersenPromise ??= BarretenbergSync.new();
  return pedersenPromise;
}

async function pedersenHash(inputs: string[]): Promise<string> {
  const api = await getPedersen();
  const result = api.pedersenHash({ inputs: inputs.map(fieldBytes), hashIndex: 0 });
  return fieldHexFromBytes(result.hash);
}

function fieldBytes(value: string): Uint8Array {
  const hex = canonicalFieldHex(value);
  return Uint8Array.from(hex.match(/.{2}/g)!.map((part) => Number.parseInt(part, 16)));
}

function nodeKey(level: number, index: number): string { return `${level}:${index}`; }
function nodeValue(nodes: NodeMap, level: number, index: number): string { return nodes.get(nodeKey(level, index)) ?? ZERO_FIELD; }

export async function credentialLeaf(input: { credentialCommitment: string; gateIdHash: string; epoch: number; credentialExpirySeconds: number; leafNonce: string; revocationHash: string }): Promise<string> {
  return pedersenHash([
    input.credentialCommitment,
    input.gateIdHash,
    numberField(input.epoch),
    numberField(input.credentialExpirySeconds),
    input.leafNonce,
    input.revocationHash,
  ]);
}

export async function merkleWitnessForLeaf(nodes: NodeMap, leafIndex: number, leaf: string): Promise<Omit<MerkleWitness, "leafNonce" | "revocationHash">> {
  const merklePath: string[] = [];
  const pathIsRight: boolean[] = [];
  let index = leafIndex;
  let current = canonicalFieldHex(leaf);
  for (let level = 0; level < CREDENTIAL_TREE_DEPTH; level += 1) {
    const isRight = index % 2 === 1;
    const sibling = nodeValue(nodes, level, isRight ? index - 1 : index + 1);
    merklePath.push(sibling);
    pathIsRight.push(isRight);
    current = isRight ? await pedersenHash([sibling, current]) : await pedersenHash([current, sibling]);
    index = Math.floor(index / 2);
  }
  return { credentialRoot: current, leafIndex, merklePath, pathIsRight };
}

async function writeLeaf(nodes: NodeMap, leafIndex: number, leaf: string): Promise<void> {
  let index = leafIndex;
  let current = canonicalFieldHex(leaf);
  nodes.set(nodeKey(0, index), current);
  for (let level = 0; level < CREDENTIAL_TREE_DEPTH; level += 1) {
    const isRight = index % 2 === 1;
    const sibling = nodeValue(nodes, level, isRight ? index - 1 : index + 1);
    current = isRight ? await pedersenHash([sibling, current]) : await pedersenHash([current, sibling]);
    index = Math.floor(index / 2);
    nodes.set(nodeKey(level + 1, index), current);
  }
}

/** Copies the tree with the given leaves zeroed, so the caller can publish one root that drops them and adds a new leaf. */
async function withLeavesZeroed(nodes: NodeMap, leafIndexes: number[]): Promise<NodeMap> {
  const working = new Map(nodes);
  for (const index of leafIndexes) await writeLeaf(working, index, ZERO_FIELD);
  return working;
}

/**
 * Zeroes the leaf in `nodes` and publishes the new root. Publishing comes first and is never rolled back:
 * a failed save must leave the credential blocked. Running the command again finds the root already
 * published and only saves the tree. Returns false when there is nothing left to do.
 */
async function publishZeroedLeaf(nodes: NodeMap, leafIndex: number, { contractRoot, publishRoot }: CredentialRevokeInput): Promise<boolean> {
  const liveRoot = canonicalFieldHex(contractRoot);
  const treeRoot = nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0);
  if (nodeValue(nodes, 0, leafIndex) === ZERO_FIELD && treeRoot === liveRoot) return false;
  await writeLeaf(nodes, leafIndex, ZERO_FIELD);
  const revokedRoot = nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0);
  if (revokedRoot === liveRoot) return true;
  if (treeRoot !== liveRoot) throw new Error("Credential tree is out of sync with the contract root");
  await publishRoot(revokedRoot, liveRoot);
  return true;
}

function numberField(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Expected a non-negative safe integer");
  const bytes = new Uint8Array(32);
  let remaining = value;
  for (let index = 31; index >= 0 && remaining > 0; index -= 1) {
    bytes[index] = remaining % 256;
    remaining = Math.floor(remaining / 256);
  }
  return fieldHexFromBytes(bytes);
}

function expirySeconds(expiresAt: string): number {
  const milliseconds = Date.parse(expiresAt);
  if (!Number.isFinite(milliseconds) || milliseconds <= Date.now()) throw new Error("Credential expiry must be in the future");
  return Math.floor(milliseconds / 1_000);
}

export function chooseCredentialLeafIndex(nodes: ReadonlyMap<string, string>, randomIndex = () => randomBytes(2).readUInt16BE(0)): number {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const index = randomIndex();
    if (!nodes.has(nodeKey(0, index))) return index;
  }
  for (let index = 0; index < 2 ** CREDENTIAL_TREE_DEPTH; index += 1) if (!nodes.has(nodeKey(0, index))) return index;
  throw new Error("Credential tree is full");
}

export class InMemoryCredentialTreeStore implements CredentialTreeStoreLike {
  private readonly nodesByGate = new Map<string, NodeMap>();
  private readonly credentials = new Map<string, CredentialRecord>();
  private queue: Promise<void> = Promise.resolve();

  async issue(input: CredentialTreeIssueInput): Promise<MerkleWitness> {
    return this.atomic(async () => {
      const nodes = this.nodesByGate.get(input.gateId) ?? new Map<string, string>();
      let expectedRoot: string;
      try {
        expectedRoot = canonicalFieldHex(input.readGateRoot ? await input.readGateRoot() : input.expectedRoot);
      } catch (error) { throw issueError("read_gate_root", error); }
      if (nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0) !== expectedRoot) throw new CredentialTreeIssueError("load_tree", "Credential tree is out of sync with the contract root");
      if (this.credentials.has(`${input.gateId}:${canonicalFieldHex(input.credentialCommitment)}`)) throw new CredentialTreeIssueError("duplicate_commitment", "Credential commitment is already in this gate");
      let working: NodeMap;
      let prepared;
      try {
        working = await withLeavesZeroed(nodes, this.liveLeavesOf(input.gateId, input.holderDigest, nodes));
        prepared = await this.prepareLeaf(working, input);
      } catch (error) { throw issueError("build_witness", error); }
      const { leafIndex, leafNonce, revocationHash, leaf, witness } = prepared;
      await input.publishRoot(witness.credentialRoot, expectedRoot);
      await writeLeaf(working, leafIndex, leaf);
      this.nodesByGate.set(input.gateId, working);
      const record: CredentialRecord = { ...witness, leafNonce, revocationHash, credentialCommitment: canonicalFieldHex(input.credentialCommitment), expiresAt: input.expiresAt, epoch: input.epoch, holderDigest: input.holderDigest };
      this.credentials.set(`${input.gateId}:${record.credentialCommitment}`, record);
      return record;
    });
  }

  async revoke(input: CredentialRevokeInput): Promise<CredentialRevokeResult> {
    return this.atomic(async () => {
      const revocationHash = canonicalFieldHex(input.revocationHash);
      const record = [...this.credentials].find(([key, value]) => key.startsWith(`${input.gateId}:`) && value.revocationHash === revocationHash)?.[1];
      if (!record) return "not_found";
      const nodes = new Map(this.nodesByGate.get(input.gateId));
      if (!await publishZeroedLeaf(nodes, record.leafIndex, input)) return "already_revoked";
      this.nodesByGate.set(input.gateId, nodes);
      return "revoked";
    });
  }

  async revocationHashes(gateId: string): Promise<string[]> {
    return [...this.credentials].filter(([key]) => key.startsWith(`${gateId}:`)).map(([, record]) => record.revocationHash);
  }

  async witnessForCredential({ gateId, credentialCommitment, expectedRoot }: { gateId: string; credentialCommitment: string; expectedRoot: string }): Promise<MerkleWitness | null> {
    const record = this.credentials.get(`${gateId}:${canonicalFieldHex(credentialCommitment)}`);
    const nodes = this.nodesByGate.get(gateId);
    if (!record || !nodes || Date.parse(record.expiresAt) <= Date.now()) return null;
    const leaf = await credentialLeaf({ credentialCommitment: record.credentialCommitment, gateIdHash: await deterministicGateIdHash(gateId), epoch: record.epoch, credentialExpirySeconds: expirySeconds(record.expiresAt), leafNonce: record.leafNonce, revocationHash: record.revocationHash });
    const witness = await merkleWitnessForLeaf(nodes, record.leafIndex, leaf);
    if (witness.credentialRoot !== canonicalFieldHex(expectedRoot)) return null;
    return { ...witness, leafNonce: record.leafNonce, revocationHash: record.revocationHash };
  }

  /** The memory store is dev-only and keeps no pending state, so it can only report whether the roots match. */
  async reconcile({ gateId, chainRoot }: { gateId: string; chainRoot: string }): Promise<ReconcileOutcome> {
    return (await this.status({ gateId, chainRoot })).inSync ? "in_sync" : "diverged";
  }

  async status({ gateId, chainRoot }: { gateId: string; chainRoot: string }): Promise<TreeStatus> {
    return { inSync: nodeValue(this.nodesByGate.get(gateId) ?? new Map(), CREDENTIAL_TREE_DEPTH, 0) === canonicalFieldHex(chainRoot), pending: false };
  }

  private liveLeavesOf(gateId: string, holderDigest: string | undefined, nodes: NodeMap): number[] {
    if (!holderDigest) return [];
    return [...this.credentials]
      .filter(([key, record]) => key.startsWith(`${gateId}:`) && record.holderDigest === holderDigest && nodeValue(nodes, 0, record.leafIndex) !== ZERO_FIELD)
      .map(([, record]) => record.leafIndex);
  }

  private async prepareLeaf(nodes: NodeMap, input: CredentialTreeIssueInput) {
    const leafIndex = chooseCredentialLeafIndex(nodes);
    const leafNonce = randomFieldHex(randomBytes(32));
    const revocationHash = randomFieldHex(randomBytes(32));
    const leaf = await credentialLeaf({
      credentialCommitment: input.credentialCommitment,
      gateIdHash: await deterministicGateIdHash(input.gateId),
      epoch: input.epoch,
      credentialExpirySeconds: expirySeconds(input.expiresAt),
      leafNonce,
      revocationHash,
    });
    const witness = await merkleWitnessForLeaf(nodes, leafIndex, leaf);
    return { leafIndex, leafNonce, revocationHash, leaf, witness };
  }

  private async atomic<T>(operation: () => Promise<T>): Promise<T> {
    const before = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await before;
    try { return await operation(); } finally { release(); }
  }
}

export class PostgresCredentialTreeStore implements CredentialTreeStoreLike {
  private readonly sql: ReturnType<typeof postgres>;
  /** Holds the gate lock for enrollments and revocations, so a queue of them never uses up the connections logins read with. */
  private readonly publishing: ReturnType<typeof postgres>;
  private readonly settling: ReturnType<typeof postgres>;

  /** One in-flight reconcile per gate in this process, so a burst of logins shares one lock attempt. */
  private readonly reconciling = new Map<string, { chainRoot: string; outcome: Promise<ReconcileOutcome> }>();

  /**
   * The gate lock belongs to one database session. A transaction pooler such as Neon's hands every query to any
   * session, so the lock could be taken on one and released on another. Pass the direct address as `lockUrl`.
   */
  constructor(url: string, lockUrl = url) {
    this.sql = postgres(url, { max: 6, idle_timeout: 20, prepare: false });
    this.publishing = postgres(lockUrl, { max: 3, idle_timeout: 20, prepare: false });
    this.settling = postgres(lockUrl, { max: 2, idle_timeout: 20, prepare: false });
  }

  async issue(input: CredentialTreeIssueInput): Promise<MerkleWitness> {
    // Root publication can take several seconds on Soroban. Keep a session
    // advisory lock during that call, but never keep a PostgreSQL transaction
    // open across the network boundary: managed Postgres services can abort an
    // idle transaction and leave the client with a generic issuance failure.
    // Every query under the lock runs on the reserved connection, so a lock
    // holder never waits for a second pool connection.
    let stage = "reserve_connection";
    let publishedRoot = "";
    let expectedRoot = canonicalFieldHex(input.expectedRoot);
    let connection: Awaited<ReturnType<typeof this.sql.reserve>> | undefined;
    let locked = false;
    try {
      connection = await this.publishing.reserve();
      stage = "acquire_gate_lock";
      await connection.unsafe("select pg_advisory_lock(hashtext($1))", [input.gateId]);
      locked = true;
      stage = "read_gate_root";
      if (input.readGateRoot) expectedRoot = canonicalFieldHex(await input.readGateRoot());
      stage = "reconcile_pending";
      const reconciled = await reconcileLocked(connection, input.gateId, expectedRoot);
      if (reconciled.outcome === "waiting") { stage = "pending_unresolved"; throw new Error("An earlier root publication has not resolved yet"); }
      if (reconciled.outcome === "diverged" && reconciled.hadPending) { stage = "tree_diverged"; throw new Error("The contract root matches neither side of the pending issuance"); }
      stage = "load_tree";
      const { nodes } = reconciled;
      if (nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0) !== expectedRoot) throw new Error("Credential tree is out of sync with the contract root");
      stage = "build_witness";
      const [existing] = await connection.unsafe("select 1 from veilpass.credential_merkle_credentials where gate_id = $1 and commitment = $2", [input.gateId, canonicalFieldHex(input.credentialCommitment)]);
      if (existing) { stage = "duplicate_commitment"; throw new Error("Credential commitment is already in this gate"); }
      const replaced: number[] = [];
      if (input.holderDigest) {
        const earlier = await connection.unsafe<Array<{ leaf_index: number }>>("select leaf_index from veilpass.credential_merkle_credentials where gate_id = $1 and holder_digest = $2", [input.gateId, input.holderDigest]);
        for (const { leaf_index } of earlier) if (nodeValue(nodes, 0, leaf_index) !== ZERO_FIELD) replaced.push(leaf_index);
      }
      // The rollback root is expectedRoot, the tree before this call, so a failed persist leaves the earlier leaves live.
      const working = await withLeavesZeroed(nodes, replaced);
      const leafIndex = chooseCredentialLeafIndex(working);
      const leafNonce = randomFieldHex(randomBytes(32));
      const revocationHash = randomFieldHex(randomBytes(32));
      const leaf = await credentialLeaf({ credentialCommitment: input.credentialCommitment, gateIdHash: await deterministicGateIdHash(input.gateId), epoch: input.epoch, credentialExpirySeconds: expirySeconds(input.expiresAt), leafNonce, revocationHash });
      const witness = await merkleWitnessForLeaf(working, leafIndex, leaf);
      stage = "persist_pending";
      // Saved before anything is sent, so whoever next holds the gate lock can finish or drop this issuance
      // even if this process dies or never learns whether the root landed. A plain insert: reconcileLocked
      // has cleared any earlier row, and a leftover one must stop this publication rather than be overwritten.
      await connection.unsafe(
        "insert into veilpass.credential_tree_pending (gate_id, base_root, new_root, leaf_index, leaf, commitment, epoch, expires_at, leaf_nonce, revocation_hash, holder_digest, replaced_leaf_indexes) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::integer[])",
        [input.gateId, expectedRoot, witness.credentialRoot, leafIndex, canonicalFieldHex(leaf), canonicalFieldHex(input.credentialCommitment), input.epoch, new Date(input.expiresAt), leafNonce, revocationHash, input.holderDigest ?? null, `{${replaced.join(",")}}`],
      );
      stage = "publish_contract_root";
      try {
        await input.publishRoot(witness.credentialRoot, expectedRoot);
      } catch (error) {
        // An unconfirmed publication may still land: keep the record for reconcile. Anything else left the root unchanged.
        if (!(error instanceof Error && error.name === "RootPublicationUnconfirmedError")) await deletePending(connection, input.gateId).catch(() => undefined);
        throw error;
      }
      publishedRoot = witness.credentialRoot;
      stage = "persist_tree";
      await inTransaction(connection, async (tx) => {
        await writeLeaf(working, leafIndex, leaf);
        await saveLeafPath(tx, input.gateId, working, leafIndex);
        for (const index of replaced) await saveLeafPath(tx, input.gateId, working, index);
        await tx.unsafe(
          "insert into veilpass.credential_merkle_credentials (commitment, gate_id, epoch, expires_at, leaf_nonce, revocation_hash, leaf_index, credential_root, holder_digest) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
          [canonicalFieldHex(input.credentialCommitment), input.gateId, input.epoch, new Date(input.expiresAt), leafNonce, revocationHash, leafIndex, witness.credentialRoot, input.holderDigest ?? null],
        );
        await tx.unsafe("delete from veilpass.credential_tree_pending where gate_id = $1", [input.gateId]);
      });
      return { ...witness, leafNonce, revocationHash };
    } catch (error) {
      // The contract root is deliberately published before a credential can
      // be returned. If the following durable write fails, compensate while
      // the per-gate advisory lock is still held so Testnet never keeps an
      // orphaned root that has no matching credential record.
      if (stage === "persist_tree" && connection) {
        stage = "rollback_contract_root";
        try {
          // Mark the row first. Reconcile then refuses to commit until the rollback transaction can no longer
          // land, so a late rollback cannot pull the chain away from a committed tree. No marked row means the
          // persist transaction did commit (it deletes the row), so there is nothing to roll back.
          const [marked] = await connection.unsafe("update veilpass.credential_tree_pending set rollback_sent_at = now() where gate_id = $1 returning 1", [input.gateId]);
          if (marked) await input.publishRoot(expectedRoot, publishedRoot);
          stage = "persist_tree";
          // The chain is back on the base root. If this delete fails, reconcile discards the row after the grace period.
          if (marked) await deletePending(connection, input.gateId).catch(() => undefined);
        } catch {
          // The stage marker below intentionally records the more serious
          // rollback failure without returning implementation details.
        }
      }
      throw issueError(stage, error);
    } finally {
      if (locked && connection) await connection.unsafe("select pg_advisory_unlock(hashtext($1))", [input.gateId]).catch(() => undefined);
      connection?.release();
    }
  }

  /** Never waits for the gate lock: a busy gate answers "busy" so the caller can ask the client to retry. */
  async reconcile({ gateId, chainRoot }: { gateId: string; chainRoot: string }): Promise<ReconcileOutcome> {
    const root = canonicalFieldHex(chainRoot);
    const inFlight = this.reconciling.get(gateId);
    if (inFlight) return inFlight.chainRoot === root ? inFlight.outcome : "busy";
    const outcome = this.tryReconcile(gateId, root).finally(() => this.reconciling.delete(gateId));
    this.reconciling.set(gateId, { chainRoot: root, outcome });
    return outcome;
  }

  async status({ gateId, chainRoot }: { gateId: string; chainRoot: string }): Promise<TreeStatus> {
    const [nodes, pending] = await Promise.all([
      loadNodes(this.sql, gateId),
      this.sql.unsafe("select 1 from veilpass.credential_tree_pending where gate_id = $1", [gateId]),
    ]);
    return { inSync: nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0) === canonicalFieldHex(chainRoot), pending: pending.length > 0 };
  }

  private async tryReconcile(gateId: string, chainRoot: string): Promise<ReconcileOutcome> {
    const connection = await this.settling.reserve();
    let locked = false;
    try {
      const [attempt] = await connection.unsafe<Array<{ locked: boolean }>>("select pg_try_advisory_lock(hashtext($1)) as locked", [gateId]);
      locked = attempt?.locked === true;
      if (!locked) return "busy";
      return (await reconcileLocked(connection, gateId, chainRoot)).outcome;
    } finally {
      if (locked) await connection.unsafe("select pg_advisory_unlock(hashtext($1))", [gateId]).catch(() => undefined);
      connection.release();
    }
  }

  async revoke(input: CredentialRevokeInput): Promise<CredentialRevokeResult> {
    const connection = await this.publishing.reserve();
    let locked = false;
    try {
      await connection.unsafe("select pg_advisory_lock(hashtext($1))", [input.gateId]);
      locked = true;
      const contractRoot = canonicalFieldHex(input.readGateRoot ? await input.readGateRoot() : input.contractRoot);
      // Settle an interrupted enrollment first. A third root would match neither side of it and block every later enrollment.
      const { outcome, hadPending, nodes } = await reconcileLocked(connection, input.gateId, contractRoot);
      if (outcome === "waiting") throw new Error("An earlier root publication has not resolved yet. Try again in a few minutes.");
      if (outcome === "diverged" && hadPending) throw new Error("The contract root matches neither side of the pending issuance");
      const [record] = await connection.unsafe<Array<{ leaf_index: number }>>("select leaf_index from veilpass.credential_merkle_credentials where gate_id = $1 and revocation_hash = $2", [input.gateId, canonicalFieldHex(input.revocationHash)]);
      if (!record) return "not_found";
      if (!await publishZeroedLeaf(nodes, record.leaf_index, { ...input, contractRoot })) return "already_revoked";
      await this.sql.begin(async (tx) => saveLeafPath(tx, input.gateId, nodes, record.leaf_index));
      return "revoked";
    } finally {
      if (locked) await connection.unsafe("select pg_advisory_unlock(hashtext($1))", [input.gateId]).catch(() => undefined);
      connection.release();
    }
  }

  async revocationHashes(gateId: string): Promise<string[]> {
    const rows = await this.sql.unsafe<Array<{ revocation_hash: string }>>("select revocation_hash from veilpass.credential_merkle_credentials where gate_id = $1", [gateId]);
    return rows.map((row) => row.revocation_hash);
  }

  async witnessForCredential({ gateId, credentialCommitment, expectedRoot }: { gateId: string; credentialCommitment: string; expectedRoot: string }): Promise<MerkleWitness | null> {
    const commitment = canonicalFieldHex(credentialCommitment);
    const rows = await this.sql.unsafe<Array<{ commitment: string; epoch: number; expires_at: Date; leaf_nonce: string; revocation_hash: string; leaf_index: number }>>(
      "select commitment, epoch, expires_at, leaf_nonce, revocation_hash, leaf_index from veilpass.credential_merkle_credentials where gate_id = $1 and commitment = $2",
      [gateId, commitment],
    );
    const record = rows[0];
    if (!record || record.expires_at.getTime() <= Date.now()) return null;
    const nodes = await loadNodes(this.sql, gateId);
    const leaf = await credentialLeaf({ credentialCommitment: record.commitment, gateIdHash: await deterministicGateIdHash(gateId), epoch: record.epoch, credentialExpirySeconds: Math.floor(record.expires_at.getTime() / 1_000), leafNonce: record.leaf_nonce, revocationHash: record.revocation_hash });
    const witness = await merkleWitnessForLeaf(nodes, record.leaf_index, leaf);
    if (witness.credentialRoot !== canonicalFieldHex(expectedRoot)) return null;
    return { ...witness, leafNonce: record.leaf_nonce, revocationHash: record.revocation_hash };
  }
}

type SqlQueries = { unsafe: ReturnType<typeof postgres>["unsafe"] };
type PendingIssuance = { base_root: string; new_root: string; leaf_index: number; leaf: string; commitment: string; epoch: number; expires_at: Date; leaf_nonce: string; revocation_hash: string; holder_digest: string | null; replaced_leaf_indexes: number[]; rollback_sent: boolean; past_grace: boolean };

/**
 * Settles an interrupted issuance against the chain root. Call only while holding the gate lock, on the
 * connection that holds it: every write to the pending table happens under the lock, so the row cannot change
 * underneath. Returns the tree as stored once this returns.
 */
async function reconcileLocked(connection: SqlQueries, gateId: string, chainRoot: string): Promise<{ outcome: ReconcileOutcome; hadPending: boolean; nodes: NodeMap }> {
  // The grace runs from the last transaction this row sent: the issuance itself, or its rollback.
  const [pending] = await connection.unsafe<PendingIssuance[]>(
    "select base_root, new_root, leaf_index, leaf, commitment, epoch, expires_at, leaf_nonce, revocation_hash, holder_digest, replaced_leaf_indexes, rollback_sent_at is not null as rollback_sent, coalesce(rollback_sent_at, created_at) <= now() - $2::integer * interval '1 millisecond' as past_grace from veilpass.credential_tree_pending where gate_id = $1",
    [gateId, PENDING_DISCARD_GRACE_MS],
  );
  const nodes = await loadNodes(connection, gateId);
  const dbRoot = nodeValue(nodes, CREDENTIAL_TREE_DEPTH, 0);
  if (!pending) {
    if (dbRoot === chainRoot) return { outcome: "in_sync", hadPending: false, nodes };
    console.error(JSON.stringify({ event: "credential_tree_out_of_sync", gateId, chainRoot, dbRoot }));
    return { outcome: "diverged", hadPending: false, nodes };
  }
  const newRoot = canonicalFieldHex(pending.new_root);
  const baseRoot = canonicalFieldHex(pending.base_root);
  const diverged = () => {
    console.error(JSON.stringify({ event: "credential_tree_diverged", gateId, chainRoot, dbRoot, pendingNewRoot: newRoot, pendingBaseRoot: baseRoot }));
    return { outcome: "diverged" as const, hadPending: true, nodes };
  };
  if (chainRoot === newRoot) {
    // A rollback that was sent but not confirmed expects newRoot, which is still live, so the contract would accept
    // it. Commit only once its time bounds have passed, or it could land after the commit and strand the tree.
    if (pending.rollback_sent && !pending.past_grace) return { outcome: "waiting", hadPending: true, nodes };
    // The root landed. Rebuild exactly what was published, replaced leaves included, so none of them stays live.
    const replaced = pending.replaced_leaf_indexes.map(Number);
    const working = await withLeavesZeroed(nodes, replaced);
    await writeLeaf(working, pending.leaf_index, pending.leaf);
    if (nodeValue(working, CREDENTIAL_TREE_DEPTH, 0) !== newRoot) return diverged();
    await inTransaction(connection, async (tx) => {
      await saveLeafPath(tx, gateId, working, pending.leaf_index);
      for (const index of replaced) await saveLeafPath(tx, gateId, working, index);
      await tx.unsafe(
        "insert into veilpass.credential_merkle_credentials (commitment, gate_id, epoch, expires_at, leaf_nonce, revocation_hash, leaf_index, credential_root, holder_digest) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
        [canonicalFieldHex(pending.commitment), gateId, pending.epoch, pending.expires_at, pending.leaf_nonce, pending.revocation_hash, pending.leaf_index, newRoot, pending.holder_digest],
      );
      await tx.unsafe("delete from veilpass.credential_tree_pending where gate_id = $1", [gateId]);
    });
    console.error(JSON.stringify({ event: "credential_tree_reconciled", gateId, action: "committed", newRoot, baseRoot }));
    return { outcome: "committed", hadPending: true, nodes: working };
  }
  if (chainRoot === baseRoot) {
    // The contract refuses a late update_root once its expected root is gone, but the base root is still live here,
    // so only the expiry of the old transaction's time bounds makes dropping the record safe.
    if (!pending.past_grace) return { outcome: "waiting", hadPending: true, nodes };
    await deletePending(connection, gateId);
    console.error(JSON.stringify({ event: "credential_tree_reconciled", gateId, action: "discarded", newRoot, baseRoot }));
    return { outcome: "discarded", hadPending: true, nodes };
  }
  return diverged();
}

async function deletePending(connection: SqlQueries, gateId: string): Promise<void> {
  await connection.unsafe("delete from veilpass.credential_tree_pending where gate_id = $1", [gateId]);
}

/**
 * Runs `work` in a transaction on the given dedicated connection. The pool's `.begin()` would take a second
 * connection while the caller holds the gate lock on this one.
 */
async function inTransaction(connection: SqlQueries, work: (tx: SqlQueries) => Promise<void>): Promise<void> {
  await connection.unsafe("begin");
  try {
    await work(connection);
    await connection.unsafe("commit");
  } catch (error) {
    await connection.unsafe("rollback").catch(() => undefined);
    throw error;
  }
}

async function loadNodes(sql: SqlQueries, gateId: string): Promise<NodeMap> {
  const rows = await sql.unsafe<Array<{ level: number; node_index: number; node_value: string }>>(
    "select level, node_index, node_value from veilpass.credential_tree_nodes where gate_id = $1",
    [gateId],
  );
  return new Map(rows.map((row) => [nodeKey(row.level, row.node_index), canonicalFieldHex(row.node_value)]));
}

/**
 * Saves the nodes from a leaf up to the root, the only ones a leaf change touches. A single statement
 * keeps the gap between publishing a root and storing it short, however large the tree is.
 */
async function saveLeafPath(sql: { unsafe: ReturnType<typeof postgres>["unsafe"] }, gateId: string, nodes: NodeMap, leafIndex: number): Promise<void> {
  const params: Array<string | number> = [gateId];
  const rows: string[] = [];
  for (let level = 0; level <= CREDENTIAL_TREE_DEPTH; level += 1) {
    const index = Math.floor(leafIndex / 2 ** level);
    const last = params.push(level, index, nodeValue(nodes, level, index));
    rows.push(`($1, $${last - 2}, $${last - 1}, $${last})`);
  }
  await sql.unsafe(
    `insert into veilpass.credential_tree_nodes (gate_id, level, node_index, node_value) values ${rows.join(", ")} on conflict (gate_id, level, node_index) do update set node_value = excluded.node_value`,
    params,
  );
}

async function deterministicGateIdHash(gateId: string): Promise<string> {
  const { createHash } = await import("node:crypto");
  const digest = createHash("sha256").update(`veilpass:gate:${gateId}`).digest();
  digest[0] &= 0x1f;
  return fieldHexFromBytes(digest);
}

export const durableCredentialTreeStoreConfigured = Boolean(process.env.DATABASE_URL);
declare global { var veilPassCredentialTreeStore: InMemoryCredentialTreeStore | undefined; }
const memoryStore = globalThis.veilPassCredentialTreeStore ?? new InMemoryCredentialTreeStore();
if (process.env.NODE_ENV !== "production") globalThis.veilPassCredentialTreeStore = memoryStore;
export const credentialTreeStore: CredentialTreeStoreLike = process.env.DATABASE_URL ? new PostgresCredentialTreeStore(process.env.DATABASE_URL, process.env.DATABASE_URL_UNPOOLED || undefined) : memoryStore;
