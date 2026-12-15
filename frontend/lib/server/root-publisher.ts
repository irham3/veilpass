import "server-only";

import { Keypair } from "@stellar/stellar-sdk";
import { basicNodeSigner } from "@stellar/stellar-sdk/contract";

import { Client } from "@/packages/contract-bindings/src";
import { canonicalFieldHex } from "@/packages/shared/src/field";
import { getStellarNetwork } from "@/lib/stellar/network";
import { readGateState } from "@/packages/shared/src/contract";

export const gateRootPublisherConfigured = Boolean(process.env.VEILPASS_GATE_OWNER_SECRET);

/**
 * A late transaction must expire before the tree store may discard its pending record
 * (PENDING_DISCARD_GRACE_MS, five minutes, counted from before this call). Preparation is capped and the
 * transaction's time bounds are pinned so the two together stay well inside that window.
 */
const PREPARE_BUDGET_MS = 60_000;
const TRANSACTION_TIMEOUT_SECONDS = 180;

/** The root did not change: the publication was refused before or by the contract. */
export class RootPublicationRejectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RootPublicationRejectedError";
  }
}

/** The transaction was sent but its result was never seen on chain. It may still land. */
export class RootPublicationUnconfirmedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RootPublicationUnconfirmedError";
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The issuer can only make an issued Merkle witness usable after the gate
 * owner has published its new root. This signer is intentionally separate
 * from the enrollment issuer key so deployments can use distinct duties.
 */
export async function publishCredentialRoot(
  { gateId, expectedEpoch, currentRoot, newRoot }: { gateId: string; expectedEpoch: number; currentRoot: string; newRoot: string },
  confirmDelaysMs: readonly number[] = [500, 1_000, 2_000, 4_000],
): Promise<void> {
  const startedAt = Date.now();
  const ownerSecret = process.env.VEILPASS_GATE_OWNER_SECRET;
  const contractId = process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID;
  const { label, rpcUrl, passphrase: networkPassphrase } = getStellarNetwork();
  if (!ownerSecret || !contractId) throw new Error("Gate root publisher is not configured");

  const owner = Keypair.fromSecret(ownerSecret);
  const state = await readGateState({ contractId, gateId, rpcUrl, networkPassphrase, sourceAccount: owner.publicKey() });
  if (state.owner !== owner.publicKey()) throw new RootPublicationRejectedError("Configured root signer does not own this gate");
  if (state.epoch !== expectedEpoch) throw new RootPublicationRejectedError("Gate epoch changed before root publication");
  // The contract now checks the epoch and the root atomically. These reads fail fast with a clear message before a transaction is built; the contract is the authority if another writer wins the race.
  if (Buffer.from(state.credential_root).toString("hex") !== canonicalFieldHex(currentRoot)) throw new RootPublicationRejectedError("Gate root changed before root publication");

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
    expected_root: Buffer.from(canonicalFieldHex(currentRoot), "hex"),
    new_root: Buffer.from(canonicalFieldHex(newRoot), "hex"),
  }, { timeoutInSeconds: TRANSACTION_TIMEOUT_SECONDS });
  if (Date.now() - startedAt > PREPARE_BUDGET_MS) throw new RootPublicationRejectedError("Gate root publication took too long to prepare");
  const ambiguous = (message: string) => {
    console.error(JSON.stringify({ event: "root_publication_ambiguous", gateId }));
    return new RootPublicationUnconfirmedError(message);
  };
  let submitted;
  try {
    submitted = await transaction.signAndSend();
  } catch (error) {
    // Once signed the transaction may already be in a ledger, whatever the RPC said.
    throw ambiguous(error instanceof Error ? error.message : "Gate root update send failed");
  }
  const result = submitted.result;
  if (result.isErr()) throw new RootPublicationRejectedError(`Gate root update was rejected: ${result.unwrapErr().message}`);

  const expectedHex = canonicalFieldHex(newRoot);
  const confirmed = async () => {
    try {
      const updated = await readGateState({ contractId, gateId, rpcUrl, networkPassphrase, sourceAccount: owner.publicKey() });
      return updated.epoch === expectedEpoch && Buffer.from(updated.credential_root).toString("hex") === expectedHex;
    } catch {
      return false;
    }
  };
  // A lagging RPC node can answer with the old root after the transaction landed, so read again before giving up.
  if (await confirmed()) return;
  for (const delay of confirmDelaysMs) {
    await sleep(delay);
    if (await confirmed()) return;
  }
  throw ambiguous(`Gate root update was not confirmed on ${label}`);
}
