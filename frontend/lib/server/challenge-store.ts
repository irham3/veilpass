import "server-only";

import { createHash, randomBytes as nodeRandomBytes, randomUUID, timingSafeEqual } from "node:crypto";

import type { VeilPassErrorCode } from "@/packages/shared/src/contracts";
import { PostgresChallengeStore } from "./postgres-challenge-store";
import { fieldHexFromDigest } from "@/packages/shared/src/field";

type StoredChallenge = { challengeDigest: string; gateId: string; origin: string; expiresAtMs: number; spent: boolean };
type ConsumeResult = { ok: true } | { ok: false; error: VeilPassErrorCode };
type Rejection = { ok: false; error: VeilPassErrorCode };
type ConsumeInput = { challengeId: string; challengeHash: string; gateId: string; origin: string; loginNullifier: string; proofExpiresAt: string };

export type IssuedChallenge = { challengeId: string; challenge: string; gateId: string; origin: string; expiresAt: string };
export interface ChallengeStoreLike { issue(input: { gateId: string; origin: string }): Promise<IssuedChallenge>; consume(input: ConsumeInput): Promise<ConsumeResult>; precheck(input: ConsumeInput): Promise<ConsumeResult>; }

export class ChallengeStore {
  private challenges = new Map<string, StoredChallenge>();
  private nullifiers = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private readonly now: () => number;
  private readonly randomBytes: () => Uint8Array;

  constructor(options: { now?: () => number; randomBytes?: () => Uint8Array } = {}) {
    this.now = options.now ?? Date.now;
    this.randomBytes = options.randomBytes ?? (() => nodeRandomBytes(32));
  }

  async issue({ gateId, origin }: { gateId: string; origin: string }): Promise<IssuedChallenge> {
    const raw = Buffer.from(this.randomBytes());
    if (raw.byteLength !== 32) throw new Error("Challenge entropy source must return exactly 32 bytes");
    const challengeId = randomUUID();
    const expiresAtMs = this.now() + 5 * 60_000;
    this.challenges.set(challengeId, { challengeDigest: challengeDigest(raw), gateId, origin, expiresAtMs, spent: false });
    return { challengeId, challenge: raw.toString("base64url"), gateId, origin, expiresAt: new Date(expiresAtMs).toISOString() };
  }

  consume(input: ConsumeInput): Promise<ConsumeResult> {
    return this.atomic(() => {
      const checked = this.check(input);
      if ("error" in checked) return checked;
      checked.record.spent = true;
      this.nullifiers.add(input.loginNullifier);
      return { ok: true };
    });
  }

  /** Read-only: the same checks as consume, without spending anything. */
  async precheck(input: ConsumeInput): Promise<ConsumeResult> {
    const checked = this.check(input);
    return "error" in checked ? checked : { ok: true };
  }

  private check(input: ConsumeInput): Rejection | { record: StoredChallenge } {
    const record = this.challenges.get(input.challengeId);
    if (!record) return { ok: false, error: "PROOF_INVALID" };
    if (record.spent || this.nullifiers.has(input.loginNullifier)) return { ok: false, error: "CHALLENGE_SPENT" };
    if (this.now() > record.expiresAtMs) return { ok: false, error: "CHALLENGE_EXPIRED" };
    const proofExpiresAt = Date.parse(input.proofExpiresAt);
    if (!Number.isFinite(proofExpiresAt) || proofExpiresAt > record.expiresAtMs + 1_000) return { ok: false, error: "PROOF_INVALID" };
    if (input.origin !== record.origin) return { ok: false, error: "ORIGIN_MISMATCH" };
    if (input.gateId !== record.gateId) return { ok: false, error: "GATE_MISMATCH" };
    const supplied = Buffer.from(input.challengeHash);
    const expected = Buffer.from(record.challengeDigest);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return { ok: false, error: "PROOF_INVALID" };
    return { record };
  }

  inspectForTest(challengeId: string): StoredChallenge | undefined { return this.challenges.get(challengeId); }

  private async atomic<T>(operation: () => T): Promise<T> {
    const before = this.queue;
    let release!: () => void;
    this.queue = new Promise<void>((resolve) => { release = resolve; });
    await before;
    try { return operation(); } finally { release(); }
  }
}

function challengeDigest(value: Uint8Array | string): string { return fieldHexFromDigest(createHash("sha256").update(value).digest()); }

export const durableChallengeStoreConfigured = Boolean(process.env.DATABASE_URL);
declare global { var veilPassMemoryChallengeStore: ChallengeStore | undefined; }
const memoryStore = globalThis.veilPassMemoryChallengeStore ?? new ChallengeStore();
if (process.env.NODE_ENV !== "production") globalThis.veilPassMemoryChallengeStore = memoryStore;
export const challengeStore: ChallengeStoreLike = process.env.DATABASE_URL ? new PostgresChallengeStore(process.env.DATABASE_URL) : memoryStore;
