import "server-only";

import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";

import { Client } from "@/packages/contract-bindings/src";
import { canonicalFieldHex } from "@/packages/shared/src/field";
import { getStellarNetwork } from "@/lib/stellar/network";
import { readGateState } from "@/packages/shared/src/contract";

export const gateRootPublisherConfigured = Boolean(process.env.VEILPASS_GATE_OWNER_SECRET);

/**
 * The issuer can only make an issued Merkle witness usable after the gate
 * owner has published its new root. This signer is intentionally separate
 * from the enrollment issuer key so deployments can use distinct duties.
 */
export async function publishCredentialRoot({ gateId, expectedEpoch, currentRoot, newRoot }: { gateId: string; expectedEpoch: number; currentRoot: string; newRoot: string }): Promise<void> {
  const ownerSecret = process.env.VEILPASS_GATE_OWNER_SECRET;
  const contractId = process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID;
  const { label, rpcUrl, passphrase: networkPassphrase } = getStellarNetwork();
  if (!ownerSecret || !contractId) throw new Error("Gate root publisher is not configured");

  const owner = Keypair.fromSecret(ownerSecret);
  const state = await readGateState({ contractId, gateId, rpcUrl, networkPassphrase, sourceAccount: owner.publicKey() });
  if (state.owner !== owner.publicKey()) throw new Error("Configured root signer does not own this gate");
  if (state.epoch !== expectedEpoch) throw new Error("Gate epoch changed before root publication");
  // The contract compares only the epoch. Without this check, a caller that read the root before a
  // revocation was published could write a root that brings the revoked credential back.
  if (Buffer.from(state.credential_root).toString("hex") !== canonicalFieldHex(currentRoot)) throw new Error("Gate root changed before root publication");

  const client = new Client({
    contractId,
    rpcUrl,
    networkPassphrase,
    publicKey: owner.publicKey(),
    signTransaction: basicNodeSigner(owner, networkPassphrase).signTransaction,
  });
  const transaction = await client.update_root({
    owner: owner.publicKey(),
    gate_id: gateId,
    expected_epoch: expectedEpoch,
    new_root: Buffer.from(canonicalFieldHex(newRoot), "hex"),
  });
  const submitted = await transaction.signAndSend();
  const result = submitted.result;
  if (result.isErr()) throw new Error(`Gate root update was rejected: ${result.unwrapErr().message}`);

  const updated = await readGateState({ contractId, gateId, rpcUrl, networkPassphrase, sourceAccount: owner.publicKey() });
  if (updated.epoch !== expectedEpoch || Buffer.from(updated.credential_root).toString("hex") !== canonicalFieldHex(newRoot)) {
    throw new Error(`Gate root update was not confirmed on ${label}`);
  }
}
