import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { fieldHexFromDigest } from "@veilpass/shared";
import { config } from "./env.mjs";

const sql = postgres(config.databaseUrl, { max: 6, idle_timeout: 20 });
const sha256 = (value) => createHash("sha256").update(value).digest();
const FIVE_MINUTES = 5 * 60_000;

/** Issues a one-use challenge bound to the exact host origin and gate. */
export async function issueChallenge({ gateId, origin }) {
  const challenge = randomBytes(32);
  const challengeId = randomUUID();
  const expiresAt = new Date(Date.now() + FIVE_MINUTES);
  await sql`insert into login_challenges (id, challenge_digest, gate_id, origin, expires_at)
            values (${challengeId}, ${fieldHexFromDigest(sha256(challenge))}, ${gateId}, ${origin}, ${expiresAt})`;
  // Rows are useless one hour after they expire: an unknown challenge is refused anyway. A failed sweep must never block a login.
  await sql`delete from login_challenges where expires_at < now() - interval '1 hour'`.catch(() => undefined);
  await sql`delete from login_nullifiers where consumed_at < now() - interval '1 day'`.catch(() => undefined);
  return { challengeId, challenge: challenge.toString("base64url"), gateId, origin, expiresAt: expiresAt.toISOString() };
}

/** The ordered checks shared by consume and precheck. Returns the rejection, or null when the challenge may be spent. */
function rejectChallenge(row, input) {
  if (!row) return { ok: false, error: "PROOF_INVALID" };
  if (row.spent_at) return { ok: false, error: "CHALLENGE_SPENT" };
  if (row.expires_at.getTime() <= Date.now()) return { ok: false, error: "CHALLENGE_EXPIRED" };
  const proofExpiresAt = Date.parse(input.proofExpiresAt);
  if (!Number.isFinite(proofExpiresAt) || proofExpiresAt > row.expires_at.getTime() + 1_000) return { ok: false, error: "PROOF_INVALID" };
  if (row.origin !== input.origin) return { ok: false, error: "ORIGIN_MISMATCH" };
  if (row.gate_id !== input.gateId) return { ok: false, error: "GATE_MISMATCH" };
  if (row.challenge_digest !== input.challengeHash) return { ok: false, error: "PROOF_INVALID" };
  return null;
}

/** ChallengeStore for verifyVeilPassProof: challenge and nullifier are spent in one transaction. */
export const challengeStore = {
  consume: (input) => sql.begin(async (tx) => {
    const [row] = await tx`select challenge_digest, gate_id, origin, expires_at, spent_at
                           from login_challenges where id = ${input.challengeId} for update`;
    const rejected = rejectChallenge(row, input);
    if (rejected) return rejected;
    const inserted = await tx`insert into login_nullifiers (digest) values (${sha256(input.loginNullifier).toString("hex")})
                              on conflict do nothing returning digest`;
    if (inserted.length !== 1) return { ok: false, error: "CHALLENGE_SPENT" };
    await tx`update login_challenges set spent_at = now() where id = ${input.challengeId}`;
    return { ok: true };
  }),
  // Read-only, so junk requests are refused before the proof check. consume still decides.
  precheck: async (input) => {
    const [row] = await sql`select challenge_digest, gate_id, origin, expires_at, spent_at
                            from login_challenges where id = ${input.challengeId}`;
    const rejected = rejectChallenge(row, input);
    if (rejected) return rejected;
    const [used] = await sql`select 1 as used from login_nullifiers where digest = ${sha256(input.loginNullifier).toString("hex")}`;
    return used ? { ok: false, error: "CHALLENGE_SPENT" } : { ok: true };
  },
};
