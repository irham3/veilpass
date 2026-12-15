import { createHash } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { issuedCredentialCanonical } from "@/lib/server/credential-issuance";
import { credentialTreeStore, durableCredentialTreeStoreConfigured } from "@/lib/server/credential-tree";
import { getGatePolicy, isAllowedGate } from "@/lib/server/gate-policy";
import { originFailure, resolveTrustedOrigin } from "@/lib/server/request-origin";
import { publicError, requestId } from "@/lib/server/responses";
import { readJsonLimited } from "@/lib/server/request-body";
import { issuedCredentialSchema } from "@/packages/credential/src/schema";

const schema = z.object({ credential: issuedCredentialSchema }).strict();

/**
 * True when the stored tree is behind the chain or has an issuance in flight. A revoked or replaced credential
 * on an in-sync tree is simply gone, so it must not queue on the gate lock.
 */
async function treeLags(gateId: string, chainRoot: string): Promise<boolean> {
  const status = await credentialTreeStore.status({ gateId, chainRoot });
  return !status.inSync || status.pending;
}

/** Returns a fresh Merkle path after another credential changes the shared root. */
export async function POST(request: NextRequest) {
  const id = requestId();
  if (process.env.NODE_ENV === "production" && !durableCredentialTreeStoreConfigured) return publicError("SERVICE_UNAVAILABLE", id, 503);
  try { resolveTrustedOrigin({ configuredOrigin: process.env.VEILPASS_LOGIN_ORIGIN, requestUrl: request.url, originHeader: request.headers.get("origin") }); }
  catch (error) { return originFailure(error, id); }
  const parsed = schema.safeParse(await readJsonLimited(request, 64_000).catch(() => null));
  if (!parsed.success) return publicError("PROOF_INVALID", id, 400);
  if (!isAllowedGate(parsed.data.credential.gateId)) return publicError("GATE_MISMATCH", id, 400);
  const credential = parsed.data.credential;
  const issuerSecret = process.env.VEILPASS_ISSUER_SECRET;
  if (!issuerSecret) return publicError("SERVICE_UNAVAILABLE", id, 503);
  let issuer: Keypair;
  try { issuer = Keypair.fromSecret(issuerSecret); } catch { return publicError("SERVICE_UNAVAILABLE", id, 503); }
  if (credential.issuerPublicKey !== issuer.publicKey() || !issuer.verify(createHash("sha256").update(issuedCredentialCanonical(credential)).digest(), Buffer.from(credential.issuerSignature, "base64"))) return publicError("PROOF_INVALID", id, 400);
  // The issuer signed expiresAt, so it can be trusted here. Checking first also spares a chain read.
  if (Date.parse(credential.expiresAt) <= Date.now()) return publicError("CREDENTIAL_EXPIRED", id, 400);
  let policy;
  try { policy = await getGatePolicy(credential.gateId); } catch { return publicError("SERVICE_UNAVAILABLE", id, 503); }
  if (!policy.active || policy.epoch !== credential.epoch) return publicError("STALE_EPOCH", id, 400);
  let witness;
  try {
    const lookup = () => credentialTreeStore.witnessForCredential({ gateId: credential.gateId, credentialCommitment: credential.commitment, expectedRoot: policy.credentialRoot });
    witness = await lookup();
    if (!witness && await treeLags(credential.gateId, policy.credentialRoot)) {
      // The stored tree can lag the chain: an interrupted issuance, or an enrollment between publish and save.
      // reconcile() never waits for the gate lock, so this public route cannot pile up pool connections behind it.
      const outcome = await credentialTreeStore.reconcile({ gateId: credential.gateId, chainRoot: policy.credentialRoot });
      if (outcome === "busy") return publicError("SERVICE_UNAVAILABLE", id, 503);
      if (outcome === "committed" || outcome === "discarded" || outcome === "in_sync") witness = await lookup();
    }
  } catch (error) {
    console.error(JSON.stringify({ event: "credential_witness_failed", requestId: id, reason: error instanceof Error ? error.name : "unknown" }));
    return publicError("SERVICE_UNAVAILABLE", id, 503);
  }
  if (!witness) return publicError("CREDENTIAL_REVOKED", id, 400);
  return NextResponse.json(witness, { headers: { "Cache-Control": "no-store" } });
}
