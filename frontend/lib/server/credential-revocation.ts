import "server-only";

import { credentialTreeStore, type CredentialRevokeResult } from "@/lib/server/credential-tree";
import { publishCredentialRoot } from "@/lib/server/root-publisher";
import { getStellarNetwork } from "@/lib/stellar/network";
import { readGateState, readRevocationState } from "@/packages/shared/src/contract";

/** Always the live contract. The development fallback root in getGatePolicy must never decide a revocation. */
function liveGate(gateId: string) {
  const contractId = process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID;
  const sourceAccount = process.env.NEXT_PUBLIC_VEILPASS_SOURCE_ACCOUNT;
  if (!contractId || !sourceAccount) throw new Error("Live gate configuration is required");
  const { rpcUrl, passphrase: networkPassphrase } = getStellarNetwork();
  return { contractId, gateId, sourceAccount, rpcUrl, networkPassphrase };
}

/** Blocks one credential by removing it from the gate's tree and publishing the new root. The credential
 * cannot be restored, but a wallet that is still eligible can enroll again and get a new one. */
export async function revokeCredential(gateId: string, revocationHash: string): Promise<CredentialRevokeResult> {
  const gate = liveGate(gateId);
  const state = await readGateState(gate);
  return credentialTreeStore.revoke({
    gateId,
    revocationHash,
    contractRoot: Buffer.from(state.credential_root).toString("hex"),
    readGateRoot: async () => Buffer.from((await readGateState(gate)).credential_root).toString("hex"),
    publishRoot: (newRoot, currentRoot) => publishCredentialRoot({ gateId, expectedEpoch: state.epoch, currentRoot, newRoot }),
  });
}

/**
 * Hosts before 0.3.0 checked the contract's revocation list. Version 0.3.0 checks only the tree, so every
 * credential on that list must leave the tree before the new verifier goes live.
 */
export async function removeContractRevocations(gateId: string): Promise<{ checked: number; removed: number }> {
  const gate = liveGate(gateId);
  const revocationHashes = await credentialTreeStore.revocationHashes(gateId);
  let removed = 0;
  for (const revocationHash of revocationHashes) {
    if (!await readRevocationState({ ...gate, revocationHash })) continue;
    if (await revokeCredential(gateId, revocationHash) === "revoked") removed += 1;
  }
  return { checked: revocationHashes.length, removed };
}
