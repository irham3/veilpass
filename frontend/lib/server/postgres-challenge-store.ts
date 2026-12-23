import "server-only";

import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";

import type { ChallengeStoreLike, IssuedChallenge } from "./challenge-store";
import type { VeilPassErrorCode } from "@/packages/shared/src/contracts";
import { fieldHexFromDigest } from "@/packages/shared/src/field";

type ConsumeInput = { challengeId: string; challengeHash: string; gateId: string; origin: string; loginNullifier: string; proofExpiresAt: string };
type ChallengeRow = { challenge_digest: string; gate_id: string; origin: string; expires_at: Date; spent_at: Date | null };
const CHALLENGE_COLUMNS = "select challenge_digest, gate_id, origin, expires_at, spent_at from veilpass.login_challenges where id = $1";

export class PostgresChallengeStore implements ChallengeStoreLike {
  private sql: ReturnType<typeof postgres>;
  constructor(url: string) { this.sql = postgres(url, { max: 6, idle_timeout: 20, prepare: false }); }

  async issue({ gateId, origin }: { gateId: string; origin: string }): Promise<IssuedChallenge> {
    const challenge = randomBytes(32); const challengeId = randomUUID(); const expiresAt = new Date(Date.now() + 5 * 60_000);
    await this.sql`insert into veilpass.login_challenges (id, challenge_digest, gate_id, origin, expires_at) values (${challengeId}, ${challengeDigest(challenge)}, ${gateId}, ${origin}, ${expiresAt})`;
    // Rows are useless one hour after they expire: an unknown challenge is refused anyway. A failed sweep must never block a login.
    await this.sql`delete from veilpass.login_challenges where expires_at < now() - interval '1 hour'`.catch(() => undefined);
    await this.sql`delete from veilpass.login_nullifiers where consumed_at < now() - interval '1 day'`.catch(() => undefined);
    return { challengeId, challenge: challenge.toString("base64url"), gateId, origin, expiresAt: expiresAt.toISOString() };
  }

  async consume(input: ConsumeInput) {
    return this.sql.begin(async (tx) => {
      const rows = await tx.unsafe<ChallengeRow[]>(`${CHALLENGE_COLUMNS} for update`, [input.challengeId]);
      const rejected = rejectChallenge(rows[0], input);
      if (rejected) {
        return rejected;
      }
      const nullifier = digest(input.loginNullifier);
      const inserted = await tx.unsafe("insert into veilpass.login_nullifiers (digest) values ($1) on conflict do nothing returning digest", [nullifier]);
      if (inserted.length !== 1) {
        return { ok: false as const, error: "CHALLENGE_SPENT" as const };
      }
      await tx.unsafe("update veilpass.login_challenges set spent_at = now() where id = $1", [input.challengeId]);
      return { ok: true as const };
    });
  }

  /** Read-only: the same checks as consume, with no lock, no transaction and no writes. */
  async precheck(input: ConsumeInput) {
    const rows = await this.sql.unsafe<ChallengeRow[]>(CHALLENGE_COLUMNS, [input.challengeId]);
    const rejected = rejectChallenge(rows[0], input);
    if (rejected) {
      return rejected;
    }
    const used = await this.sql.unsafe("select 1 from veilpass.login_nullifiers where digest = $1", [digest(input.loginNullifier)]);
    return used.length > 0 ? { ok: false as const, error: "CHALLENGE_SPENT" as const } : { ok: true as const };
  }
}

/** The ordered checks shared by consume and precheck. Returns the rejection, or null when the challenge may be spent. */
function rejectChallenge(record: ChallengeRow | undefined, input: ConsumeInput): { ok: false; error: VeilPassErrorCode } | null {
  if (!record) {
    return { ok: false, error: "PROOF_INVALID" };
  }
  if (record.spent_at) {
    return { ok: false, error: "CHALLENGE_SPENT" };
  }
  if (record.expires_at.getTime() <= Date.now()) {
    return { ok: false, error: "CHALLENGE_EXPIRED" };
  }
  const proofExpiresAt = Date.parse(input.proofExpiresAt);
  if (!Number.isFinite(proofExpiresAt) || proofExpiresAt > record.expires_at.getTime() + 1_000) {
    return { ok: false, error: "PROOF_INVALID" };
  }
  if (record.origin !== input.origin) {
    return { ok: false, error: "ORIGIN_MISMATCH" };
  }
  if (record.gate_id !== input.gateId) {
    return { ok: false, error: "GATE_MISMATCH" };
  }
  if (record.challenge_digest !== input.challengeHash) {
    return { ok: false, error: "PROOF_INVALID" };
  }
  return null;
}

function digest(value: Uint8Array | string): string { return createHash("sha256").update(value).digest("hex"); }
function challengeDigest(value: Uint8Array | string): string { return fieldHexFromDigest(createHash("sha256").update(value).digest()); }
