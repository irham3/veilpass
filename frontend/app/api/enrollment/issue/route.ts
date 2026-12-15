import { createHash, createHmac } from "node:crypto";
import { Keypair } from "@stellar/stellar-sdk";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { durableEnrollmentStoreConfigured, enrollmentStore } from "@/lib/server/enrollment-store";
import { enrollmentQuota } from "@/lib/server/enrollment-quota";
import { buildIssuedCredentialPayload, issuedCredentialCanonical } from "@/lib/server/credential-issuance";
import { CredentialTreeIssueError, credentialTreeStore, durableCredentialTreeStoreConfigured } from "@/lib/server/credential-tree";
import { getGatePolicy } from "@/lib/server/gate-policy";
import { gateRootPublisherConfigured, publishCredentialRoot } from "@/lib/server/root-publisher";
import { originFailure, resolveTrustedOrigin } from "@/lib/server/request-origin";
import { publicError, requestId } from "@/lib/server/responses";
import { readJsonLimited } from "@/lib/server/request-body";
import { canonicalFieldHex } from "@/packages/shared/src/field";
import { checkWalletEligibility } from "@/lib/stellar/eligibility";
import { verifyStellarMessageSignature } from "@/lib/stellar/message-signature";

const schema = z.object({ challengeId: z.string().uuid(), address: z.string().min(1).max(128), message: z.string().min(1).max(1024), gateId: z.string().min(1).max(128), signature: z.string().min(1).max(1024), commitment: z.string().regex(/^[a-f0-9]{64}$/) }).strict();

function unavailable(id: string, stage: string) {
  console.error(JSON.stringify({ event: "enrollment_issue_failed", requestId: id, stage }));
  return publicError("SERVICE_UNAVAILABLE", id, 503);
}

export async function POST(request: NextRequest) {
  const id = requestId();
  if (process.env.NODE_ENV === "production" && (!durableEnrollmentStoreConfigured || !durableCredentialTreeStoreConfigured || !gateRootPublisherConfigured)) return publicError("SERVICE_UNAVAILABLE", id, 503);
  try { resolveTrustedOrigin({ configuredOrigin: process.env.VEILPASS_LOGIN_ORIGIN, requestUrl: request.url, originHeader: request.headers.get("origin") }); } catch (error) { return originFailure(error, id); }
  const parsed = schema.safeParse(await readJsonLimited(request, 8_192).catch(() => null));
  if (!parsed.success) return publicError("PROOF_INVALID", id, 400);
  if (!verifyStellarMessageSignature(parsed.data)) return publicError("PROOF_INVALID", id, 400);
  const consumed = await enrollmentStore.consume({ challengeId: parsed.data.challengeId, address: parsed.data.address, message: parsed.data.message, gateId: parsed.data.gateId });
  if (!consumed) return publicError("CHALLENGE_SPENT", id, 400);
  // The balance can move to another wallet during the five minutes a challenge lives, so check once more before the gate owner pays for a root.
  const eligibility = await checkWalletEligibility(parsed.data.address).catch(() => ({ eligible: false, configured: false }));
  if (!eligibility.configured) return publicError("SERVICE_UNAVAILABLE", id, 503);
  if (!eligibility.eligible) return publicError("NOT_ELIGIBLE", id, 403);
  const issuerSecret = process.env.VEILPASS_ISSUER_SECRET;
  if (!issuerSecret) return publicError("SERVICE_UNAVAILABLE", id, 503);
  let issuer: Keypair; try { issuer = Keypair.fromSecret(issuerSecret); } catch { return publicError("SERVICE_UNAVAILABLE", id, 503); }
  // Keyed and gate-scoped, so the stored value names no wallet. Never log or return it.
  const holderDigest = createHmac("sha256", issuerSecret).update(`veilpass:holder:v1:${parsed.data.gateId}:${parsed.data.address}`).digest("hex");
  let policy;
  try { policy = await getGatePolicy(parsed.data.gateId); }
  catch { return publicError("SERVICE_UNAVAILABLE", id, 503); }
  if (!policy.active) return publicError("CREDENTIAL_REVOKED", id, 400);
  try { canonicalFieldHex(policy.credentialRoot); }
  catch { return publicError("SERVICE_UNAVAILABLE", id, 503); }
  // Issuing publishes a root in a transaction the gate owner pays for, so the quota comes first.
  let quotaDay;
  try { quotaDay = await enrollmentQuota.reserve({ address: parsed.data.address, gateId: parsed.data.gateId }); }
  catch { return unavailable(id, "enrollment_quota"); }
  if (quotaDay === null) {
    // Many funded wallets can use up the gate limit. That caps the owner's spend, so operators need to see it happen.
    console.warn(JSON.stringify({ event: "enrollment_quota_reached", requestId: id, gateId: parsed.data.gateId }));
    return publicError("RATE_LIMITED", id, 429);
  }
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString();
  let witness;
  try {
    witness = await credentialTreeStore.issue({
      gateId: parsed.data.gateId,
      epoch: policy.epoch,
      credentialCommitment: parsed.data.commitment,
      expiresAt,
      expectedRoot: policy.credentialRoot,
      holderDigest,
      readGateRoot: async () => (await getGatePolicy(parsed.data.gateId)).credentialRoot,
      publishRoot: async (newRoot, currentRoot) => publishCredentialRoot({ gateId: parsed.data.gateId, expectedEpoch: policy.epoch, currentRoot, newRoot }),
    });
  } catch (error) {
    // A repeated commitment is the client's fault and nothing was published. It keeps its quota unit so it is no free probe.
    if (error instanceof CredentialTreeIssueError && error.stage === "duplicate_commitment") return publicError("PROOF_INVALID", id, 400);
    const stage = error instanceof CredentialTreeIssueError ? error.stage : "unknown";
    if (error instanceof CredentialTreeIssueError && error.beforePublication) {
      // Nothing reached the chain, so the visitor should not lose a daily enrollment for our failure.
      await enrollmentQuota.release({ address: parsed.data.address, gateId: parsed.data.gateId, day: quotaDay })
        .catch(() => console.error(JSON.stringify({ event: "enrollment_quota_release_failed", requestId: id })));
    }
    return unavailable(id, `credential_tree.${stage}`);
  }
  let payload;
  try {
    payload = buildIssuedCredentialPayload({
      gateId: parsed.data.gateId,
      commitment: parsed.data.commitment,
      witness,
      issuerPublicKey: issuer.publicKey(),
      policy,
      expiresAt,
    });
  } catch { return unavailable(id, "credential_payload"); }
  const issuerSignature = issuer.sign(createHash("sha256").update(issuedCredentialCanonical(payload)).digest()).toString("base64");
  return NextResponse.json({ ...payload, issuerSignature }, { status: 201, headers: { "Cache-Control": "no-store" } });
}
