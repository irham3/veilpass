import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { cookieValue, readSession, deleteSession } = vi.hoisted(() => ({ cookieValue: vi.fn(), readSession: vi.fn(), deleteSession: vi.fn() }));

vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookieValue }) }));
vi.mock("@/lib/server/session-store", () => ({ sessionStore: { read: readSession, delete: deleteSession } }));

import { DELETE, GET } from "@/app/api/session/route";

describe("GET /api/session", () => {
  afterEach(() => vi.unstubAllEnvs());
  beforeEach(() => {
    cookieValue.mockReset();
    readSession.mockReset();
  });

  it("returns a minimized non-cacheable authenticated session", async () => {
    cookieValue.mockReturnValue({ value: "opaque-token" });
    readSession.mockResolvedValue({ privateAppId: "private-app-id", gateId: "premium-holder", expiresAtMs: Date.now() + 60_000 });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ authenticated: true, privateAppId: "private-app-id", gateId: "premium-holder" });
    expect(readSession).toHaveBeenCalledWith("opaque-token");
  });

  it("does not read the store or expose identifiers without a cookie", async () => {
    const response = await GET();
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({ authenticated: false });
    expect(readSession).not.toHaveBeenCalled();
  });

  it("reads the __Host- cookie in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    await GET();
    expect(cookieValue).toHaveBeenCalledWith("__Host-vp_session");
  });
});

describe("DELETE /api/session", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("removes the stored session and expires the cookie", async () => {
    cookieValue.mockReturnValue({ value: "opaque-token" });
    const response = await DELETE();
    expect(response.status).toBe(204);
    expect(deleteSession).toHaveBeenCalledWith("opaque-token");
    expect(response.headers.get("set-cookie")).toMatch(/^vp_session=;/);
  });

  it("expires the __Host- cookie with Secure in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    cookieValue.mockReturnValue({ value: "opaque-token" });
    const cookie = (await DELETE()).headers.get("set-cookie");
    expect(cookie).toMatch(/^__Host-vp_session=;/);
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("Path=/");
  });

  it("succeeds without touching the store when nobody is signed in", async () => {
    cookieValue.mockReturnValue(undefined);
    deleteSession.mockReset();
    expect((await DELETE()).status).toBe(204);
    expect(deleteSession).not.toHaveBeenCalled();
  });
});
