/* c8 ignore file */
import type { VeilPassErrorCode } from "@veilpass/shared";

/**
 * `verifyVeilPassProof` canonicalizes `challengeHash` and `loginNullifier` before it calls the store:
 * 64 lowercase hex characters, no `0x` prefix. Compare and hash them as received.
 */
export type ChallengeConsumeInput = {
  challengeId: string;
  challengeHash: string;
  gateId: string;
  origin: string;
  loginNullifier: string;
  proofExpiresAt: string;
};

export type ChallengeConsumeResult =
  | { ok: true }
  | { ok: false; error: VeilPassErrorCode };

/**
 * Host-owned persistence boundary. The implementation must consume the
 * challenge and nullifier atomically to prevent concurrent replay.
 */
export interface ChallengeStore {
  /** Atomically spends the challenge and the nullifier. The only authority on replay. */
  consume(input: ChallengeConsumeInput): Promise<ChallengeConsumeResult>;
  /**
   * Optional, read-only. Applies the same checks as `consume` without changing anything, so the verifier
   * can refuse an unknown, expired, spent or mismatched request before it pays for a proof check.
   * It is advisory: `consume` decides. Throw only for infrastructure failures.
   */
  precheck?(input: ChallengeConsumeInput): Promise<ChallengeConsumeResult>;
}
