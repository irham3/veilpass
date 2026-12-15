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
  consume(input: ChallengeConsumeInput): Promise<ChallengeConsumeResult>;
}
