import "server-only";

import { createHash } from "node:crypto";
import postgres from "postgres";

type ReserveInput = { address: string; gateId: string };
/** The UTC day a reservation was charged to, so a refund cannot land on the next day's count. */
type ReleaseInput = ReserveInput & { day: string };
type Limits = { wallet: number; gate: number };

/** Counts one enrollment for today (UTC). Resolves false, and counts nothing, when the wallet or the gate has used its daily limit. */
export interface EnrollmentQuota {
  /** Takes one unit and returns the UTC day it was charged to, or null when a limit is reached. */
  reserve(input: ReserveInput): Promise<string | null>;
  /** Gives back one unit taken by `reserve` when the enrollment failed before anything was published. Never goes below zero. */
  release(input: ReleaseInput): Promise<void>;
}

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const utcDay = () => new Date().toISOString().slice(0, 10);

function positiveInteger(value: string | undefined, fallback: number) {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const dailyLimits = (): Limits => ({
  wallet: positiveInteger(process.env.VEILPASS_ENROLLMENT_WALLET_DAILY_LIMIT, 3),
  gate: positiveInteger(process.env.VEILPASS_ENROLLMENT_GATE_DAILY_LIMIT, 200),
});

export class MemoryEnrollmentQuota implements EnrollmentQuota {
  private day = "";
  private counts = new Map<string, number>();

  async reserve({ address, gateId }: ReserveInput) {
    const today = utcDay();
    if (today !== this.day) {
      this.day = today;
      this.counts.clear();
    }
    const limits = dailyLimits();
    const { gateKey, walletKey } = this.keys({ address, gateId });
    const gateCount = this.counts.get(gateKey) ?? 0;
    const walletCount = this.counts.get(walletKey) ?? 0;
    if (gateCount >= limits.gate || walletCount >= limits.wallet) return null;
    this.counts.set(gateKey, gateCount + 1);
    this.counts.set(walletKey, walletCount + 1);
    return today;
  }

  async release({ day, ...input }: ReleaseInput) {
    if (day !== this.day) return;
    for (const key of Object.values(this.keys(input))) {
      const count = this.counts.get(key) ?? 0;
      if (count > 0) this.counts.set(key, count - 1);
    }
  }

  private keys({ address, gateId }: ReserveInput) {
    return { gateKey: JSON.stringify([gateId]), walletKey: JSON.stringify([gateId, digest(address)]) };
  }
}

export class PostgresEnrollmentQuota implements EnrollmentQuota {
  private sql: ReturnType<typeof postgres>;

  constructor(url: string) { this.sql = postgres(url, { max: 6, idle_timeout: 20, prepare: false }); }

  async reserve({ address, gateId }: ReserveInput) {
    const limits = dailyLimits();
    const today = utcDay();
    const addressDigest = digest(address);
    return this.sql.begin(async (tx) => {
      // One lock per gate, so concurrent serverless calls cannot pass the same limit twice.
      await tx.unsafe("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`enrollment_quota:${gateId}`]);
      await tx.unsafe("delete from veilpass.enrollment_quota where gate_id = $1 and day < $2::date - 1", [gateId, today]);
      const [usage] = await tx.unsafe<{ gate_total: string; wallet_total: string }[]>("select coalesce(sum(count), 0)::text as gate_total, coalesce(sum(count) filter (where address_digest = $3), 0)::text as wallet_total from veilpass.enrollment_quota where gate_id = $1 and day = $2::date", [gateId, today, addressDigest]);
      if (Number(usage.gate_total) >= limits.gate || Number(usage.wallet_total) >= limits.wallet) return null;
      await tx.unsafe("insert into veilpass.enrollment_quota (gate_id, day, address_digest, count) values ($1, $2::date, $3, 1) on conflict (gate_id, day, address_digest) do update set count = veilpass.enrollment_quota.count + 1", [gateId, today, addressDigest]);
      return today;
    });
  }

  async release({ address, gateId, day }: ReleaseInput) {
    await this.sql.begin(async (tx) => {
      await tx.unsafe("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`enrollment_quota:${gateId}`]);
      await tx.unsafe("update veilpass.enrollment_quota set count = greatest(count - 1, 0) where gate_id = $1 and day = $2::date and address_digest = $3", [gateId, day, digest(address)]);
    });
  }
}

export const enrollmentQuota: EnrollmentQuota = process.env.DATABASE_URL ? new PostgresEnrollmentQuota(process.env.DATABASE_URL) : new MemoryEnrollmentQuota();
