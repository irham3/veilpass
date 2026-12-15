import { createHash, timingSafeEqual } from "node:crypto";

import { canonicalFieldHex, normalizeOrigin, proofResultSchema, veilPassErrorCodeSchema, type ProofResult, type VerifyResult, type VeilPassErrorCode } from "@veilpass/shared";
import type { ChallengeConsumeInput, ChallengeStore } from "./types";

export type GatePolicy = { active: boolean; epoch: number; credentialRoot: string; owner?: string };
export type ProofVerifier = (proofResult: ProofResult) => Promise<boolean> | boolean;
const MAX_FUTURE_PROOF_CLOCK_SKEW_MS = 5 * 60_000;

export async function verifyVeilPassProof({ proofResult, expectedOrigin, expectedGateId, store, policy, verifyProof, now = Date.now, requestId }: { proofResult: unknown; expectedOrigin: string; expectedGateId: string; store: ChallengeStore; policy: GatePolicy; verifyProof: ProofVerifier; now?: () => number; requestId: string }): Promise<VerifyResult> {
  const parsed = proofResultSchema.safeParse(proofResult);
  if (!parsed.success) {
    logVerificationFailure(requestId, "PROOF_INVALID");
    return failure("PROOF_INVALID", requestId);
  }
  const result: ProofResult = parsed.data;
  const input = result.publicInputs;
  let normalizedExpected: string;
  try { normalizedExpected = normalizeOrigin(expectedOrigin); } catch {
    logVerificationFailure(requestId, "ORIGIN_MISMATCH");
    return failure("ORIGIN_MISMATCH", requestId);
  }
  if (!safeEqual(input.origin, normalizedExpected)) {
    logVerificationFailure(requestId, "ORIGIN_MISMATCH");
    return failure("ORIGIN_MISMATCH", requestId);
  }
  if (!safeEqual(input.gateId, expectedGateId)) {
    logVerificationFailure(requestId, "GATE_MISMATCH");
    return failure("GATE_MISMATCH", requestId);
  }
  const proofCreatedAt = Date.parse(input.proofCreatedAt);
  // Browser and serverless clocks can drift. The proof still has to expire
  // within its server-issued five-minute challenge and the challenge is checked
  // again atomically on consume, so allow at most that same future skew here.
  if (!Number.isFinite(proofCreatedAt) || proofCreatedAt > now() + MAX_FUTURE_PROOF_CLOCK_SKEW_MS || proofCreatedAt < now() - 10 * 60_000) {
    logVerificationFailure(requestId, "PROOF_INVALID", "invalid_proof_time");
    return failure("PROOF_INVALID", requestId);
  }
  // proofExpiresAt is the challenge's own expiry. The credential's lifetime is enforced inside the circuit.
  const proofExpiresAt = Date.parse(input.proofExpiresAt);
  // NaN compares false with everything, so an unparsable expiry would otherwise pass as "not expired".
  if (!Number.isFinite(proofExpiresAt)) {
    logVerificationFailure(requestId, "PROOF_INVALID", "invalid_proof_time");
    return failure("PROOF_INVALID", requestId);
  }
  if (proofExpiresAt <= now()) {
    logVerificationFailure(requestId, "CHALLENGE_EXPIRED");
    return failure("CHALLENGE_EXPIRED", requestId);
  }
  if (!policy.active) {
    logVerificationFailure(requestId, "CREDENTIAL_REVOKED");
    return failure("CREDENTIAL_REVOKED", requestId);
  }
  if (input.epoch !== policy.epoch) {
    logVerificationFailure(requestId, "STALE_EPOCH");
    return failure("STALE_EPOCH", requestId);
  }
  const fields = canonicalFields(input);
  const policyRoot = canonicalOrNull(policy.credentialRoot);
  if (!fields) {
    logVerificationFailure(requestId, "PROOF_INVALID", "non_canonical_field");
    return failure("PROOF_INVALID", requestId);
  }
  if (!policyRoot || !safeEqual(fields.credentialRoot, policyRoot)) {
    logVerificationFailure(requestId, "PROOF_INVALID", "credential_root_mismatch");
    return failure("PROOF_INVALID", requestId);
  }
  const canonicalResult: ProofResult = { ...result, publicInputs: { ...input, ...fields } };
  const consumeInput: ChallengeConsumeInput = { challengeId: result.challengeId, challengeHash: fields.challengeHash, gateId: input.gateId, origin: input.origin, loginNullifier: fields.loginNullifier, proofExpiresAt: input.proofExpiresAt };
  // A read-only store check before the expensive proof check. consume below stays the only authority.
  if (store.precheck) {
    let pre: unknown;
    try { pre = await store.precheck(consumeInput); } catch {
      logVerificationFailure(requestId, "SERVICE_UNAVAILABLE", "precheck_failed");
      return failure("SERVICE_UNAVAILABLE", requestId);
    }
    if (!isOk(pre)) {
      const error = storeErrorCode(pre);
      logVerificationFailure(requestId, error, "precheck_rejected");
      return failure(error, requestId);
    }
  }
  let proofAccepted: unknown;
  try { proofAccepted = await verifyProof(canonicalResult); } catch {
    logVerificationFailure(requestId, "SERVICE_UNAVAILABLE", "verifier_failed");
    return failure("SERVICE_UNAVAILABLE", requestId);
  }
  if (proofAccepted !== true) {
    logVerificationFailure(requestId, "PROOF_INVALID", "cryptographic_proof_rejected");
    return failure("PROOF_INVALID", requestId);
  }
  let consumed: unknown;
  try { consumed = await store.consume(consumeInput); } catch {
    logVerificationFailure(requestId, "SERVICE_UNAVAILABLE", "consume_failed");
    return failure("SERVICE_UNAVAILABLE", requestId);
  }
  if (!isOk(consumed)) {
    const error = storeErrorCode(consumed);
    logVerificationFailure(requestId, error, "consume_rejected");
    return failure(error, requestId);
  }
  return { ok: true, eligible: true, privateAppId: fields.privateAppId, gateId: input.gateId, epoch: input.epoch, origin: input.origin, expiresAt: input.proofExpiresAt };
}

function failure(error: VeilPassErrorCode, requestId: string): VerifyResult { return { ok: false, error, requestId }; }
function logVerificationFailure(requestId: string, reason: VeilPassErrorCode, stage?: string): void {
  console.error(JSON.stringify({ event: "proof_verification_rejected", requestId, reason, stage }));
}
function isOk(value: unknown): boolean { return typeof value === "object" && value !== null && (value as { ok?: unknown }).ok === true; }
function storeErrorCode(value: unknown): VeilPassErrorCode {
  const code = veilPassErrorCodeSchema.safeParse((value as { error?: unknown } | null | undefined)?.error);
  return code.success ? code.data : "SERVICE_UNAVAILABLE";
}
function safeEqual(left: string, right: string): boolean { const a = createHash("sha256").update(left).digest(); const b = createHash("sha256").update(right).digest(); return timingSafeEqual(a, b); }
type CanonicalFields = { challengeHash: string; credentialRoot: string; privateAppId: string; loginNullifier: string };
function canonicalFields(input: ProofResult["publicInputs"]): CanonicalFields | null {
  try {
    return {
      challengeHash: canonicalFieldHex(input.challengeHash),
      credentialRoot: canonicalFieldHex(input.credentialRoot),
      privateAppId: canonicalFieldHex(input.privateAppId),
      loginNullifier: canonicalFieldHex(input.loginNullifier),
    };
  } catch { return null; }
}
function canonicalOrNull(value: string): string | null {
  try { return canonicalFieldHex(value); } catch { return null; }
}
