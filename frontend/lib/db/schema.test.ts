import { getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { contractSyncCursors, credentialMerkleCredentials, credentialTreeNodes, credentialTreePending, demoAssetClaims, demoAssetClaimChallenges, demoSessions, enrollmentChallenges, enrollmentQuota, issuerCredentials, loginChallenges, loginNullifiers } from "./schema";

describe("durable VeilPass schema", () => {
  it("maps every durable store to the intended namespaced table", () => {
    expect([loginChallenges, loginNullifiers, enrollmentChallenges, enrollmentQuota, demoAssetClaimChallenges, demoAssetClaims, issuerCredentials, credentialMerkleCredentials, credentialTreeNodes, demoSessions, contractSyncCursors, credentialTreePending].map(getTableName)).toEqual([
      "login_challenges", "login_nullifiers", "enrollment_challenges", "enrollment_quota", "demo_asset_claim_challenges", "demo_asset_claims", "issuer_credentials", "credential_merkle_credentials", "credential_tree_nodes", "demo_sessions", "contract_sync_cursors", "credential_tree_pending",
    ]);
  });

  it("enforces compound keys for credential leaves and Merkle tree nodes", () => {
    expect(getTableConfig(credentialMerkleCredentials).primaryKeys[0]?.columns.map(({ name }) => name)).toEqual(["gate_id", "commitment"]);
    expect(getTableConfig(credentialTreeNodes).primaryKeys[0]?.columns.map(({ name }) => name)).toEqual(["gate_id", "level", "node_index"]);
    expect(getTableConfig(enrollmentQuota).primaryKeys[0]?.columns.map(({ name }) => name)).toEqual(["gate_id", "day", "address_digest"]);
    // One pending issuance per gate: the gate lock serializes issuance, so a second row would mean two publications in flight.
    expect(getTableConfig(credentialTreePending).columns.find((column) => column.name === "gate_id")?.primary).toBe(true);
  });

  it("indexes challenge expiry for the sweep and the holder digest for re-enrollment", () => {
    const indexed = (table: Parameters<typeof getTableConfig>[0]) => getTableConfig(table).indexes.map(({ config }) => [config.name, config.columns.map((column) => ("name" in column ? column.name : ""))]);
    expect(indexed(enrollmentChallenges)).toEqual([["enrollment_challenges_expires_idx", ["expires_at"]]]);
    expect(indexed(demoAssetClaimChallenges)).toEqual([["demo_asset_claim_challenges_expires_idx", ["expires_at"]]]);
    expect(indexed(credentialMerkleCredentials)).toEqual([["credential_merkle_credentials_holder_idx", ["gate_id", "holder_digest"]]]);
  });
});
