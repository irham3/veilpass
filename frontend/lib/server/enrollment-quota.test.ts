import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { sql, txUnsafe } = vi.hoisted(() => ({ sql: { begin: vi.fn() }, txUnsafe: vi.fn() }));
vi.mock("postgres", () => ({ default: vi.fn(() => sql) }));

import { MemoryEnrollmentQuota, PostgresEnrollmentQuota } from "./enrollment-quota";

const wallet = { address: "GWALLET", gateId: "gate-a" };

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2026-12-13T23:00:00Z") });
  txUnsafe.mockReset();
  sql.begin.mockReset().mockImplementation(async (callback: (tx: { unsafe: typeof txUnsafe }) => Promise<unknown>) => callback({ unsafe: txUnsafe }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.resetModules(); });

describe("in-memory enrollment quota", () => {
  it("limits each wallet per gate and starts again on the next UTC day", async () => {
    vi.stubEnv("VEILPASS_ENROLLMENT_WALLET_DAILY_LIMIT", "not-a-number");
    const quota = new MemoryEnrollmentQuota();
    for (let attempt = 0; attempt < 3; attempt += 1) expect(await quota.reserve(wallet)).not.toBeNull();
    expect(await quota.reserve(wallet)).toBeNull();
    expect(await quota.reserve({ ...wallet, gateId: "gate-b" })).not.toBeNull();
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    expect(await quota.reserve(wallet)).not.toBeNull();
  });

  it("limits the whole gate across wallets", async () => {
    vi.stubEnv("VEILPASS_ENROLLMENT_GATE_DAILY_LIMIT", "1");
    const quota = new MemoryEnrollmentQuota();
    expect(await quota.reserve(wallet)).not.toBeNull();
    expect(await quota.reserve({ ...wallet, address: "GOTHER" })).toBeNull();
  });

  it("gives back a released unit", async () => {
    const quota = new MemoryEnrollmentQuota();
    let day: string | null = null;
    for (let attempt = 0; attempt < 3; attempt += 1) day = await quota.reserve(wallet);
    await quota.release({ ...wallet, day: day! });
    expect(await quota.reserve(wallet)).not.toBeNull();
    expect(await quota.reserve(wallet)).toBeNull();
  });

  it("ignores a release for a day that has already ended", async () => {
    const quota = new MemoryEnrollmentQuota();
    for (let attempt = 0; attempt < 3; attempt += 1) await quota.reserve(wallet);
    await quota.release({ ...wallet, day: "2000-01-01" });
    expect(await quota.reserve(wallet)).toBeNull();
  });

  it("never releases below zero", async () => {
    const quota = new MemoryEnrollmentQuota();
    const day = await quota.reserve({ ...wallet, gateId: "gate-other" });
    await quota.release({ ...wallet, day: day! });
    for (let attempt = 0; attempt < 3; attempt += 1) expect(await quota.reserve(wallet)).not.toBeNull();
    expect(await quota.reserve(wallet)).toBeNull();
  });
});

describe("PostgreSQL enrollment quota", () => {
  const usage = (gate: number, own: number) => txUnsafe.mockImplementation(async (query: string) => query.startsWith("select coalesce") ? [{ gate_total: String(gate), wallet_total: String(own) }] : []);
  const queries = () => txUnsafe.mock.calls.map(([query]) => String(query));

  it("locks before counting and stores a digest instead of the address", async () => {
    usage(199, 2);
    expect(await new PostgresEnrollmentQuota("postgres://test").reserve(wallet)).not.toBeNull();
    expect(queries()[0]).toContain("pg_advisory_xact_lock");
    const insert = txUnsafe.mock.calls.at(-1)!;
    expect(insert[0]).toContain("insert into veilpass.enrollment_quota");
    expect(insert[1]).toEqual(["gate-a", "2026-12-13", createHash("sha256").update("GWALLET").digest("hex")]);
  });

  it.each([[200, 0], [10, 3]])("counts nothing once a limit is reached (gate %i, wallet %i)", async (gate, own) => {
    usage(gate, own);
    expect(await new PostgresEnrollmentQuota("postgres://test").reserve(wallet)).toBeNull();
    expect(queries().some((query) => query.startsWith("insert"))).toBe(false);
  });

  it("releases under the same lock without going below zero", async () => {
    txUnsafe.mockResolvedValue([]);
    await new PostgresEnrollmentQuota("postgres://test").release({ ...wallet, day: "2026-12-12" });
    expect(queries()[0]).toContain("pg_advisory_xact_lock");
    expect(txUnsafe.mock.calls[0][1]).toEqual(["enrollment_quota:gate-a"]);
    expect(queries()[1]).toContain("greatest(count - 1, 0)");
    // The reserved day, not today: a refund after midnight must not lower the next day's count.
    expect(txUnsafe.mock.calls[1][1]).toEqual(["gate-a", "2026-12-12", createHash("sha256").update("GWALLET").digest("hex")]);
  });

  it("is used whenever a database is configured", async () => {
    vi.resetModules();
    vi.stubEnv("DATABASE_URL", "postgres://test");
    const quota = await import("./enrollment-quota");
    expect(quota.enrollmentQuota).toBeInstanceOf(quota.PostgresEnrollmentQuota);
  });
});
