import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { inspectRuntimeConfiguration, getGatePolicy, status } = vi.hoisted(() => ({
  inspectRuntimeConfiguration: vi.fn(),
  getGatePolicy: vi.fn(),
  status: vi.fn(),
}));

vi.mock("@/lib/server/runtime-config", () => ({ inspectRuntimeConfiguration }));
vi.mock("@/lib/server/credential-tree", () => ({ credentialTreeStore: { status } }));
vi.mock("@/lib/server/gate-policy", () => ({
  getGatePolicy,
  allowedGateIds: () => (process.env.VEILPASS_GATE_IDS ?? "").split(",").map((value) => value.trim()).filter(Boolean),
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health integration boundary", () => {
  it("returns readiness issue codes without leaking configuration values", async () => {
    inspectRuntimeConfiguration.mockReturnValue({
      ok: false,
      issues: ["DATABASE_URL_INVALID"],
      checks: { database: false },
    });

    const response = await GET();
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(payload).toEqual({
      ok: false,
      issues: ["DATABASE_URL_INVALID"],
      checks: { database: false },
    });
    expect(JSON.stringify(payload)).not.toMatch(/password|secret|postgresql:\/\//i);
  });

  it("returns 200 for a deployment-ready configuration", async () => {
    inspectRuntimeConfiguration.mockReturnValue({ ok: true, issues: [], checks: { database: true } });

    const response = await GET();

    expect(response.status).toBe(200);
  });
});

describe("GET /api/health tree detail", () => {
  const detailRequest = (authorization?: string) => new Request("http://localhost/api/health", { headers: authorization ? { authorization } : {} });

  beforeEach(() => {
    inspectRuntimeConfiguration.mockReturnValue({ ok: true, issues: [], checks: { database: true } });
    getGatePolicy.mockReset().mockImplementation(async (gateId: string) => {
      if (gateId === "broken") throw new Error(`rpc failed for ${"ab".repeat(32)}`);
      return { credentialRoot: "cd".repeat(32) };
    });
    status.mockReset().mockResolvedValue({ inSync: false, pending: true });
    vi.stubEnv("VEILPASS_GATE_IDS", "premium-holder, broken");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("adds no detail without a configured token or with a wrong or missing header", async () => {
    vi.stubEnv("VEILPASS_HEALTH_TOKEN", "");
    expect(await (await GET(detailRequest("Bearer "))).json()).not.toHaveProperty("trees");
    vi.stubEnv("VEILPASS_HEALTH_TOKEN", "operator-token");
    expect(await (await GET(detailRequest("Bearer wrong"))).json()).not.toHaveProperty("trees");
    expect(await (await GET(detailRequest())).json()).not.toHaveProperty("trees");
    expect(await (await GET()).json()).not.toHaveProperty("trees");
    expect(status).not.toHaveBeenCalled();
  });

  it("reports per-gate sync booleans for the operator token without roots or error text", async () => {
    vi.stubEnv("VEILPASS_HEALTH_TOKEN", "operator-token");
    const response = await GET(detailRequest("Bearer operator-token"));
    const payload = await response.json();
    expect(response.status).toBe(200);
    expect(payload.trees).toEqual([{ gateId: "premium-holder", inSync: false, pending: true }, { gateId: "broken", error: true }]);
    expect(status).toHaveBeenCalledExactlyOnceWith({ gateId: "premium-holder", chainRoot: "cd".repeat(32) });
    expect(JSON.stringify(payload)).not.toMatch(/[0-9a-f]{64}|rpc failed/);
  });
});
