// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Barretenberg } from "@aztec/bb.js";

const mocks = vi.hoisted(() => {
  const api = { poseidon2Hash: vi.fn(), destroy: vi.fn() };
  const noir = { init: vi.fn(), execute: vi.fn() };
  const backend = { generateProof: vi.fn() };
  return {
    api,
    noir,
    backend,
    bbNew: vi.fn(async () => api),
    Noir: vi.fn(function Noir() { return noir; }),
    UltraHonkBackend: vi.fn(function UltraHonkBackend() { return backend; }),
  };
});

vi.mock("@noir-lang/noir_js", () => ({ Noir: mocks.Noir }));
const storage = vi.hoisted(() => ({ del: vi.fn(), get: vi.fn(), set: vi.fn() }));
vi.mock("idb-keyval", () => storage);
vi.mock("@aztec/bb.js", () => ({ Barretenberg: { new: mocks.bbNew }, UltraHonkBackend: mocks.UltraHonkBackend }));

import { canonicalFieldHex, u64ToFieldHex } from "../../shared/src/field";

const mockedApi = mocks.api as unknown as Barretenberg;

const origin = "https://app-a.example";
const credential = {
  gateId: "premium-holder",
  epoch: 3,
  commitment: "01".repeat(32),
  credentialSalt: "02".repeat(32),
  credentialRoot: "03".repeat(32),
  leafIndex: 7,
  leafNonce: "04".repeat(32),
  merklePath: Array.from({ length: 16 }, (_, index) => (index + 5).toString(16).padStart(2, "0").repeat(32)),
  pathIsRight: Array.from({ length: 16 }, (_, index) => index % 2 === 1),
  revocationHash: "06".repeat(32),
  expiresAt: new Date(Date.now() + 300_000).toISOString(),
  issuerPublicKey: "GISSUER",
  issuerSignature: "signature",
  subjectSecret: "07".repeat(32),
  storedAt: new Date().toISOString(),
};
const challenge = {
  challengeId: "challenge-unit",
  challenge: Buffer.from("one-time challenge").toString("base64url"),
  origin,
  gateId: "premium-holder",
  expiresAt: new Date(Date.now() + 240_000).toISOString(),
};

function expectedInputs(input: Record<string, string | number | string[] | boolean[]>) {
  return [
    input.credential_root,
    input.gate_id_hash,
    u64ToFieldHex(input.epoch as number),
    input.normalized_origin_hash,
    input.challenge_hash,
    u64ToFieldHex(input.proof_expiry as number),
    u64ToFieldHex(input.current_time as number),
    input.private_app_id,
    input.login_nullifier,
  ].map((field) => canonicalFieldHex(String(field)));
}

async function loadPipeline() {
  return import("./noir");
}

beforeEach(() => {
  vi.resetModules();
  storage.get.mockReset().mockResolvedValue(undefined);
  storage.set.mockReset().mockResolvedValue(undefined);
  mocks.api.destroy.mockReset().mockResolvedValue(undefined);
  mocks.api.poseidon2Hash.mockReset().mockImplementation(async ({ inputs }: { inputs: Uint8Array[] }) => ({ hash: new Uint8Array(32).fill((inputs[0][31] | 0x10) & 0x1f) }));
  mocks.noir.init.mockReset().mockResolvedValue(undefined);
  mocks.noir.execute.mockReset().mockResolvedValue({ witness: "fixture-witness" });
  mocks.backend.generateProof.mockReset().mockImplementation(async () => {
    const input = mocks.noir.execute.mock.calls.at(-1)?.[0] as Record<string, string | number | string[] | boolean[]>;
    return { proof: Uint8Array.from([1, 2, 3, 254]), publicInputs: expectedInputs(input) };
  });
  mocks.bbNew.mockReset().mockResolvedValue(mocks.api);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ bytecode: "fixture-bytecode" }), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("browser Noir proving pipeline", () => {
  it("loads and caches the circuit, binds every public input, and preserves an injected backend", async () => {
    const fetchMock = vi.mocked(fetch);
    const statuses: string[] = [];
    const { proveMembership } = await loadPipeline();
    const first = await proveMembership({ challenge, credential, _api: mockedApi, onStatus: (status) => statuses.push(status) });
    const second = await proveMembership({ challenge, credential, _api: mockedApi });

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith("/proof/veilpass_membership.json", { cache: "no-cache" });
    expect(mocks.Noir).toHaveBeenCalledWith({ bytecode: "fixture-bytecode" });
    expect(mocks.noir.init).toHaveBeenCalledTimes(2);
    expect(mocks.backend.generateProof).toHaveBeenCalledWith("fixture-witness");
    expect(first).toMatchObject({ challengeId: "challenge-unit", proof: "AQID/g==", publicInputs: { gateId: "premium-holder", origin, epoch: 3 } });
    expect(second.challengeId).toBe("challenge-unit");
    expect(statuses).toEqual([
      "Loading the pinned membership circuit",
      "Initializing the local proving engine",
      "Creating the membership proof locally",
    ]);
    expect(mocks.api.destroy).not.toHaveBeenCalled();
  });

  it("rejects a missing circuit artifact and does not cache it as a successful proof", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("missing", { status: 404 }));
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({ challenge, credential, _api: mockedApi })).rejects.toThrow("pinned VeilPass circuit artifact is unavailable");
    expect(mocks.api.poseidon2Hash).not.toHaveBeenCalled();
    expect(mocks.backend.generateProof).not.toHaveBeenCalled();
  });

  it("rejects expired inputs before loading circuit or starting the prover", async () => {
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({
      challenge: { ...challenge, expiresAt: new Date(Date.now() - 1).toISOString() },
      credential,
      _api: mockedApi,
    })).rejects.toThrow("credential or login challenge has expired");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps every value that identifies the credential out of the proof payload", async () => {
    const { proveMembership } = await loadPipeline();
    const payload = JSON.stringify(await proveMembership({ challenge, credential, _api: mockedApi }));
    for (const value of [credential.commitment, credential.revocationHash, credential.leafNonce, credential.credentialSalt, credential.subjectSecret, credential.expiresAt]) expect(payload).not.toContain(value);
    const { publicInputs } = JSON.parse(payload);
    expect(publicInputs.proofExpiresAt).toBe(challenge.expiresAt);
    expect(Date.parse(publicInputs.proofCreatedAt) % 1_000).toBe(0);
  });

  it("binds the nullifier to its domain, the challenge and the origin", async () => {
    const { proveMembership } = await loadPipeline();
    const { publicInputs } = await proveMembership({ challenge, credential, _api: mockedApi });
    const hashed = mocks.api.poseidon2Hash.mock.calls.map(([{ inputs }]) => inputs.map((field: Uint8Array) => Buffer.from(field).toString("hex")));
    expect(hashed[1]).toEqual([
      Buffer.from("veilpass-nullifier").toString("hex").padStart(64, "0"),
      credential.subjectSecret,
      publicInputs.challengeHash,
      hashed[0][3],
    ]);
    expect(hashed[0][0]).toBe(Buffer.from("veilpass-app-id").toString("hex").padStart(64, "0"));
  });

  it.each([
    ["a challenge that outlives the login window", { expiresAt: new Date(Date.now() + 3_600_000).toISOString() }, {}, "valid for too long"],
    ["a credential that expires before the challenge", {}, { expiresAt: new Date(Date.now() + 60_000).toISOString() }, "Enroll again"],
  ])("refuses %s, so the proof never reveals the credential expiry", async (_name, challengeChange, credentialChange, message) => {
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({ challenge: { ...challenge, ...challengeChange }, credential: { ...credential, ...credentialChange }, _api: mockedApi })).rejects.toThrow(message);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a credential timestamp before the Unix epoch", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("1960-01-01T00:00:00.000Z"));
    const { proveMembership } = await loadPipeline();
    const timestamp = "1960-01-01T00:02:00.000Z";

    await expect(proveMembership({
      challenge: { ...challenge, expiresAt: "1960-01-01T00:01:00.000Z" },
      credential: { ...credential, expiresAt: timestamp },
      _api: mockedApi,
    })).rejects.toThrow("Invalid credential timestamp");
    expect(mocks.noir.execute).not.toHaveBeenCalled();
  });

  it("rejects malformed timestamps when encoding the circuit inputs", async () => {
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({
      challenge: { ...challenge, expiresAt: "not-a-timestamp" },
      credential,
      _api: mockedApi,
    })).rejects.toThrow("Invalid time value");
    expect(mocks.backend.generateProof).not.toHaveBeenCalled();
  });

  it("rejects backend public-input drift and releases an internally owned proving backend", async () => {
    mocks.backend.generateProof.mockResolvedValueOnce({ proof: new Uint8Array([1]), publicInputs: ["00"] });
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({ challenge, credential })).rejects.toThrow("public inputs did not match");
    expect(mocks.bbNew).toHaveBeenCalledOnce();
    expect(mocks.api.destroy).toHaveBeenCalledOnce();
  });

  it("uses a warm engine for one proof and loads a new one for the next", async () => {
    const { proveMembership, warmProver } = await loadPipeline();
    warmProver();
    warmProver();
    await vi.waitFor(() => expect(mocks.bbNew).toHaveBeenCalledOnce());
    await proveMembership({ challenge, credential });
    expect(mocks.bbNew).toHaveBeenCalledOnce();
    await proveMembership({ challenge, credential });
    expect(mocks.bbNew).toHaveBeenCalledTimes(2);
  });

  it.each([[2 ** 19 * 64, 2 ** 17 * 64], [2 ** 17 * 64, null]])("keeps %i stored setup bytes usable", async (stored, trimmedTo) => {
    storage.get.mockResolvedValue(new Uint8Array(stored));
    const { proveMembership } = await loadPipeline();
    await proveMembership({ challenge, credential });
    expect(storage.set.mock.calls.map(([key, data]) => [key, data.length])).toEqual(trimmedTo ? [["g1Data", trimmedTo]] : []);
    expect(mocks.bbNew).toHaveBeenCalledWith({ srsSize: 2 ** 17 });
  });

  it.each([["is damaged", false], ["cannot be used at all", true]])("still starts the engine when storage %s", async (_, blocked) => {
    storage.get.mockRejectedValue(new Error("unreadable"));
    storage.del.mockReset().mockImplementation(async () => { if (blocked) throw new Error("blocked"); });
    const { proveMembership } = await loadPipeline();
    await expect(proveMembership({ challenge, credential })).resolves.toMatchObject({ challengeId: "challenge-unit" });
    expect(storage.del).toHaveBeenCalledWith("g1Data");
  });

  it("loads everything again after warming up failed", async () => {
    mocks.bbNew.mockRejectedValueOnce(new Error("offline"));
    vi.mocked(fetch).mockRejectedValueOnce(new Error("offline"));
    const { proveMembership, warmProver } = await loadPipeline();
    warmProver();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(proveMembership({ challenge, credential })).resolves.toMatchObject({ challengeId: "challenge-unit" });
  });

  it("destroys its backend after proof-generation failures and creates a commitment with fresh browser secrets", async () => {
    mocks.noir.execute.mockRejectedValueOnce(new Error("witness failed"));
    const { createCredentialSecrets, proveMembership } = await loadPipeline();
    await expect(proveMembership({ challenge, credential })).rejects.toThrow("witness failed");
    expect(mocks.api.destroy).toHaveBeenCalledOnce();

    const getRandomValues = vi.fn((bytes: Uint8Array) => {
      bytes.fill(getRandomValues.mock.calls.length + 1);
      return bytes;
    });
    vi.stubGlobal("crypto", { getRandomValues });
    const secrets = await createCredentialSecrets();
    expect(secrets.subjectSecret).toMatch(/^[a-f0-9]{64}$/);
    expect(secrets.credentialSalt).toMatch(/^[a-f0-9]{64}$/);
    expect(secrets.commitment).toMatch(/^[a-f0-9]{64}$/);
    expect(mocks.bbNew).toHaveBeenCalledWith({ skipSrsInit: true });
    expect(getRandomValues).toHaveBeenCalledTimes(2);
  });
});
