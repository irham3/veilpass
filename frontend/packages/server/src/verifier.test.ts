import { createHash } from "node:crypto";
import { proofResultSchema, type ProofResult } from "@veilpass/shared";
import { describe, expect, it, vi } from "vitest";

import { ChallengeStore } from "@/lib/server/challenge-store";
import { createSimulatedProof, verifySimulatedProof } from "@/packages/proof/src/simulated";
import { fieldHexFromDigest } from "@/packages/shared/src/field";
import { verifyVeilPassProof } from "./verifier";

const field = (n: number) => n.toString(16).padStart(64, "0");

describe("verifyVeilPassProof", () => {
  it("keeps credential and origin values out of rejection logs", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const privateOrigin = "https://private-origin.example";
    await verifyVeilPassProof({ proofResult: null, expectedOrigin: privateOrigin, expectedGateId: "private-gate", store: new ChallengeStore(), policy: { active: true, epoch: 1, credentialRoot: "secret-root" }, verifyProof: () => false, requestId: "support-ref" });
    await verifyVeilPassProof({ proofResult: { ...createSimulatedProof({ challengeId: "challenge", publicInputs: { gateId: "private-gate", epoch: 1, origin: "https://attacker.example", challengeHash: "hash", credentialRoot: "secret-root", privateAppId: "private-app", loginNullifier: "nullifier-secret", proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z" }, key: "key" }) }, expectedOrigin: privateOrigin, expectedGateId: "private-gate", store: new ChallengeStore(), policy: { active: true, epoch: 1, credentialRoot: "secret-root" }, verifyProof: () => false, now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "support-ref" });
    const logs = log.mock.calls.map((args) => String(args[0])).join(" ");
    expect(logs).toContain('"requestId":"support-ref"');
    for (const secret of [privateOrigin, "https://attacker.example", "secret-root", "nullifier-secret"]) expect(logs).not.toContain(secret);
    log.mockRestore();
  });

  it("returns only minimized success fields and rejects replay", async () => {
    const store = new ChallengeStore({ now: () => Date.parse("2026-08-02T08:00:00.000Z"), randomBytes: () => Buffer.alloc(32, 3) });
    const challenge = await store.issue({ gateId: "premium-holder", origin: "https://app.example" });
    const challengeHash = fieldHexFromDigest(createHash("sha256").update(Buffer.from(challenge.challenge, "base64url")).digest());
    const proofResult = createSimulatedProof({ challengeId: challenge.challengeId, publicInputs: { gateId: "premium-holder", epoch: 7, origin: "https://app.example", challengeHash, credentialRoot: field(1), privateAppId: field(2), loginNullifier: field(3), proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z" }, key: "test-key" });
    const policy = { active: true, epoch: 7, credentialRoot: field(1) };
    const verified = await verifyVeilPassProof({ proofResult, expectedOrigin: "https://app.example", expectedGateId: "premium-holder", store, policy, verifyProof: (result) => verifySimulatedProof({ proofResult: result, key: "test-key" }), now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "request-1" });
    expect(verified).toEqual({ ok: true, eligible: true, privateAppId: field(2), gateId: "premium-holder", epoch: 7, origin: "https://app.example", expiresAt: "2026-08-02T08:05:00.000Z" });
    expect(JSON.stringify(verified)).not.toMatch(/proof|nullifier|root|revocation|wallet/i);
    await expect(verifyVeilPassProof({ proofResult, expectedOrigin: "https://app.example", expectedGateId: "premium-holder", store, policy, verifyProof: (result) => verifySimulatedProof({ proofResult: result, key: "test-key" }), now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "request-2" })).resolves.toEqual({ ok: false, error: "CHALLENGE_SPENT", requestId: "request-2" });
  });

  it("rejects origin, stale policy, revocation, expiry, and invalid proof", async () => {
    const store = new ChallengeStore();
    const base = { challengeId: "missing", proof: "bad", publicInputs: { gateId: "gate", epoch: 1, origin: "https://app.example", challengeHash: field(1), credentialRoot: field(2), privateAppId: field(3), loginNullifier: field(4), proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z" } };
    const args = { proofResult: base, expectedOrigin: "https://other.example", expectedGateId: "gate", store, policy: { active: true, epoch: 1, credentialRoot: field(2) }, verifyProof: () => true, now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "r" };
    await expect(verifyVeilPassProof(args)).resolves.toMatchObject({ ok: false, error: "ORIGIN_MISMATCH" });
    await expect(verifyVeilPassProof({ ...args, expectedOrigin: "https://app.example", policy: { ...args.policy, epoch: 2 } })).resolves.toMatchObject({ ok: false, error: "STALE_EPOCH" });
    await expect(verifyVeilPassProof({ ...args, expectedOrigin: "https://app.example", policy: { ...args.policy, active: false } })).resolves.toMatchObject({ ok: false, error: "CREDENTIAL_REVOKED" });
    await expect(verifyVeilPassProof({ ...args, proofResult: { ...base, publicInputs: { ...base.publicInputs, proofCreatedAt: "2026-08-02T08:59:00.000Z" } }, expectedOrigin: "https://app.example", now: () => Date.parse("2026-08-02T09:00:00.000Z") })).resolves.toMatchObject({ ok: false, error: "CHALLENGE_EXPIRED" });
    await expect(verifyVeilPassProof({ ...args, expectedOrigin: "https://app.example" })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
  });

  it("fails closed for every protocol boundary before consuming a challenge", async () => {
    const store = { consume: async () => ({ ok: true as const }) };
    const base = { challengeId: "challenge", proof: "proof", publicInputs: { gateId: "gate", epoch: 1, origin: "https://app.example", challengeHash: field(1), credentialRoot: field(2), privateAppId: field(3), loginNullifier: field(4), proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z" } };
    const common = { expectedOrigin: "https://app.example", expectedGateId: "gate", store, policy: { active: true, epoch: 1, credentialRoot: field(2) }, verifyProof: () => true, now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "boundary" };
    await expect(verifyVeilPassProof({ ...common, proofResult: null })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    await expect(verifyVeilPassProof({ ...common, proofResult: { ...base, publicInputs: { ...base.publicInputs, proofCreatedAt: "2026-08-02T08:02:00.000Z" } } })).resolves.toMatchObject({ ok: true, eligible: true });
    await expect(verifyVeilPassProof({ ...common, proofResult: base, expectedOrigin: "not-an-origin" })).resolves.toMatchObject({ ok: false, error: "ORIGIN_MISMATCH" });
    await expect(verifyVeilPassProof({ ...common, proofResult: { ...base, publicInputs: { ...base.publicInputs, gateId: "other" } } })).resolves.toMatchObject({ ok: false, error: "GATE_MISMATCH" });
    await expect(verifyVeilPassProof({ ...common, proofResult: { ...base, publicInputs: { ...base.publicInputs, proofCreatedAt: "not-a-date" } } })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    await expect(verifyVeilPassProof({ ...common, proofResult: { ...base, publicInputs: { ...base.publicInputs, proofCreatedAt: "2026-08-02T08:06:00.001Z" } } })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    await expect(verifyVeilPassProof({ ...common, proofResult: { ...base, publicInputs: { ...base.publicInputs, proofExpiresAt: "2026-08-02T07:59:00.000Z" } } })).resolves.toMatchObject({ ok: false, error: "CHALLENGE_EXPIRED" });
    await expect(verifyVeilPassProof({ ...common, proofResult: base, policy: { ...common.policy, credentialRoot: field(9) } })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    await expect(verifyVeilPassProof({ ...common, proofResult: base, policy: { ...common.policy, credentialRoot: "not-a-root" } })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    await expect(verifyVeilPassProof({ ...common, proofResult: base, verifyProof: () => false })).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
    const consumed = { consume: async () => ({ ok: false as const, error: "CHALLENGE_EXPIRED" as const }) };
    await expect(verifyVeilPassProof({ ...common, proofResult: base, store: consumed })).resolves.toMatchObject({ ok: false, error: "CHALLENGE_EXPIRED" });
  });

  it("rejects an unparsable expiry even if the schema let it through", async () => {
    const proofResult: ProofResult = { challengeId: "challenge", proof: "proof", publicInputs: { gateId: "gate", epoch: 1, origin: "https://app.example", challengeHash: "hash", credentialRoot: "root", privateAppId: "private", loginNullifier: "null", proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "not-a-date" } };
    const parse = vi.spyOn(proofResultSchema, "safeParse").mockReturnValue({ success: true, data: proofResult });
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await expect(verifyVeilPassProof({ proofResult, expectedOrigin: "https://app.example", expectedGateId: "gate", store: { consume: async () => ({ ok: true as const }) }, policy: { active: true, epoch: 1, credentialRoot: "root" }, verifyProof: () => true, now: () => Date.parse("2026-08-02T08:00:00.000Z"), requestId: "nan-expiry" })).resolves.toEqual({ ok: false, error: "PROOF_INVALID", requestId: "nan-expiry" });
    parse.mockRestore();
    log.mockRestore();
  });
});

const NOW = Date.parse("2026-08-02T08:00:00.000Z");
const ORIGIN = "https://app.example";
const canonicalId = `${"0".repeat(60)}abcd`;

async function issue(store: ChallengeStore) {
  const challenge = await store.issue({ gateId: "premium-holder", origin: ORIGIN });
  const challengeHash = fieldHexFromDigest(createHash("sha256").update(Buffer.from(challenge.challenge, "base64url")).digest());
  return { challenge, challengeHash };
}

function proofFor(input: { challengeId: string; challengeHash: string; privateAppId: string; loginNullifier: string; credentialRoot?: string }) {
  return {
    challengeId: input.challengeId,
    proof: "proof",
    publicInputs: {
      gateId: "premium-holder", epoch: 7, origin: ORIGIN, challengeHash: input.challengeHash,
      credentialRoot: input.credentialRoot ?? `${"0".repeat(62)}ff`, privateAppId: input.privateAppId, loginNullifier: input.loginNullifier,
      proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z",
    },
  };
}

const policy = { active: true, epoch: 7, credentialRoot: `${"0".repeat(62)}ff` };
const base = { expectedOrigin: ORIGIN, expectedGateId: "premium-holder", policy, now: () => NOW, requestId: "canonical" };

describe("canonical public inputs", () => {
  it.each([canonicalId, `0x${canonicalId}`, canonicalId.toUpperCase(), "abcd", "0xABCD", `0X${canonicalId}`])(
    "returns one privateAppId for the spelling %s",
    async (spelling) => {
      const store = new ChallengeStore({ now: () => NOW, randomBytes: () => Buffer.alloc(32, 3) });
      const { challenge, challengeHash } = await issue(store);
      const verifyProof = vi.fn(() => true);
      const result = await verifyVeilPassProof({ ...base, store, verifyProof, proofResult: proofFor({ challengeId: challenge.challengeId, challengeHash, privateAppId: spelling, loginNullifier: "0".repeat(63) + "1" }) });
      expect(result).toMatchObject({ ok: true, privateAppId: canonicalId });
      expect(verifyProof).toHaveBeenCalledWith(expect.objectContaining({ publicInputs: expect.objectContaining({ privateAppId: canonicalId }) }));
    },
  );

  it("treats two spellings of one nullifier as the same nullifier", async () => {
    const store = new ChallengeStore({ now: () => NOW, randomBytes: () => Buffer.alloc(32, 3) });
    const first = await issue(store);
    const second = await issue(store);
    const nullifier = `${"0".repeat(60)}beef`;
    const one = await verifyVeilPassProof({ ...base, store, verifyProof: () => true, proofResult: proofFor({ challengeId: first.challenge.challengeId, challengeHash: first.challengeHash, privateAppId: canonicalId, loginNullifier: nullifier }) });
    const two = await verifyVeilPassProof({ ...base, store, verifyProof: () => true, proofResult: proofFor({ challengeId: second.challenge.challengeId, challengeHash: second.challengeHash, privateAppId: canonicalId, loginNullifier: `0x${nullifier.toUpperCase()}` }) });
    expect(one).toMatchObject({ ok: true });
    expect(two).toEqual({ ok: false, error: "CHALLENGE_SPENT", requestId: "canonical" });
  });

  it("matches the policy root across spellings and padding", async () => {
    const store = new ChallengeStore({ now: () => NOW, randomBytes: () => Buffer.alloc(32, 3) });
    const { challenge, challengeHash } = await issue(store);
    const result = await verifyVeilPassProof({ ...base, store, verifyProof: () => true, policy: { ...policy, credentialRoot: "0xFF" }, proofResult: proofFor({ challengeId: challenge.challengeId, challengeHash, privateAppId: canonicalId, loginNullifier: "0".repeat(63) + "2" }) });
    expect(result).toMatchObject({ ok: true });
  });

  it.each(["not-hex", "f".repeat(64), "0x"])("rejects the non-field value %s before the proof check or consume", async (bad) => {
    const verifyProof = vi.fn(() => true);
    const consume = vi.fn(async () => ({ ok: true as const }));
    const result = await verifyVeilPassProof({ ...base, store: { consume }, verifyProof, proofResult: proofFor({ challengeId: "c", challengeHash: "0".repeat(63) + "1", privateAppId: bad, loginNullifier: "0".repeat(63) + "3" }) });
    expect(result).toEqual({ ok: false, error: "PROOF_INVALID", requestId: "canonical" });
    expect(verifyProof).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  });
});

describe("precheck and failure containment", () => {
  const proofResult = { challengeId: "challenge", proof: "proof", publicInputs: { gateId: "gate", epoch: 1, origin: ORIGIN, challengeHash: field(1), credentialRoot: field(2), privateAppId: field(3), loginNullifier: field(4), proofCreatedAt: "2026-08-02T08:00:00.000Z", proofExpiresAt: "2026-08-02T08:05:00.000Z" } };
  const policy = { active: true, epoch: 1, credentialRoot: field(2) };
  type Store = Parameters<typeof verifyVeilPassProof>[0]["store"];
  function run(store: Store, verifyProof: () => Promise<boolean> | boolean = vi.fn(() => true)) {
    return verifyVeilPassProof({ proofResult, expectedOrigin: ORIGIN, expectedGateId: "gate", store, policy, verifyProof, now: () => NOW, requestId: "contained" });
  }
  const okConsume = () => vi.fn(async () => ({ ok: true as const }));

  it("refuses a precheck rejection before the proof check or consume", async () => {
    const consume = okConsume();
    const verifyProof = vi.fn(() => true);
    await expect(run({ consume, precheck: async () => ({ ok: false, error: "PROOF_INVALID" }) }, verifyProof)).resolves.toEqual({ ok: false, error: "PROOF_INVALID", requestId: "contained" });
    expect(verifyProof).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  });

  it("passes the precheck error code through", async () => {
    const verifyProof = vi.fn(() => true);
    await expect(run({ consume: okConsume(), precheck: async () => ({ ok: false, error: "CHALLENGE_SPENT" }) }, verifyProof)).resolves.toMatchObject({ ok: false, error: "CHALLENGE_SPENT" });
    expect(verifyProof).not.toHaveBeenCalled();
  });

  it("runs precheck, then the proof check, then consume", async () => {
    const consume = okConsume();
    const precheck = vi.fn(async () => ({ ok: true as const }));
    const verifyProof = vi.fn(() => true);
    await expect(run({ consume, precheck }, verifyProof)).resolves.toMatchObject({ ok: true });
    expect(verifyProof).toHaveBeenCalledTimes(1);
    expect(consume).toHaveBeenCalledTimes(1);
    expect(precheck.mock.invocationCallOrder[0]).toBeLessThan(verifyProof.mock.invocationCallOrder[0]);
    expect(verifyProof.mock.invocationCallOrder[0]).toBeLessThan(consume.mock.invocationCallOrder[0]);
  });

  it("still accepts a store without precheck", async () => {
    const consume = okConsume();
    await expect(run({ consume })).resolves.toMatchObject({ ok: true });
    expect(consume).toHaveBeenCalledTimes(1);
  });

  it("answers SERVICE_UNAVAILABLE when precheck throws", async () => {
    const verifyProof = vi.fn(() => true);
    await expect(run({ consume: okConsume(), precheck: async () => { throw new Error("db down"); } }, verifyProof)).resolves.toMatchObject({ ok: false, error: "SERVICE_UNAVAILABLE" });
    expect(verifyProof).not.toHaveBeenCalled();
  });

  it("answers SERVICE_UNAVAILABLE when verifyProof throws", async () => {
    const consume = okConsume();
    await expect(run({ consume }, () => { throw new Error("verifier crashed"); })).resolves.toMatchObject({ ok: false, error: "SERVICE_UNAVAILABLE" });
    expect(consume).not.toHaveBeenCalled();
  });

  it("treats a truthy non-boolean proof answer as invalid", async () => {
    for (const answer of ["yes" as unknown as boolean, 1 as unknown as boolean]) {
      const consume = okConsume();
      await expect(run({ consume }, () => answer)).resolves.toMatchObject({ ok: false, error: "PROOF_INVALID" });
      expect(consume).not.toHaveBeenCalled();
    }
  });

  it("answers SERVICE_UNAVAILABLE when consume throws", async () => {
    await expect(run({ consume: async () => { throw new Error("db down"); } })).resolves.toMatchObject({ ok: false, error: "SERVICE_UNAVAILABLE" });
  });

  it("answers SERVICE_UNAVAILABLE for a malformed consume result", async () => {
    await expect(run({ consume: async () => ({ ok: false, error: "NOT_A_CODE" }) as unknown as Awaited<ReturnType<Store["consume"]>> })).resolves.toMatchObject({ ok: false, error: "SERVICE_UNAVAILABLE" });
    await expect(run({ consume: async () => undefined as unknown as Awaited<ReturnType<Store["consume"]>> })).resolves.toMatchObject({ ok: false, error: "SERVICE_UNAVAILABLE" });
  });

  it("never logs a caught error message", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const leak = () => { throw new Error("db password leaked"); };
    await run({ consume: okConsume(), precheck: async () => leak() });
    await run({ consume: okConsume() }, leak);
    await run({ consume: async () => leak() });
    const logs = log.mock.calls.map((args) => String(args[0])).join(" ");
    expect(log).toHaveBeenCalled();
    expect(logs).not.toContain("db password leaked");
    log.mockRestore();
  });
});
