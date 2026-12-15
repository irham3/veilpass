import { afterEach, describe, expect, it, vi } from "vitest";

import { TrustedOriginConfigError, originFailure, resolveTrustedOrigin } from "./request-origin";

describe("resolveTrustedOrigin", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses deployment configuration and requires the request Origin to match", () => {
    expect(resolveTrustedOrigin({ configuredOrigin: "https://APP.Example:443", requestUrl: "http://internal:3000/api", originHeader: "https://app.example" })).toBe("https://app.example");
    expect(() => resolveTrustedOrigin({ configuredOrigin: "https://app.example", requestUrl: "https://app.example/api", originHeader: "https://evil.example" })).toThrow("origin mismatch");
  });

  it("permits request URL fallback only for loopback development", () => {
    expect(resolveTrustedOrigin({ requestUrl: "http://localhost:3000/api", originHeader: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(() => resolveTrustedOrigin({ requestUrl: "https://app.example/api", originHeader: "https://app.example" })).toThrow("configured host origin");
  });

  it("refuses the loopback fallback in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(() => resolveTrustedOrigin({ requestUrl: "http://localhost:3000/api", originHeader: "http://localhost:3000" })).toThrow("configured host origin");
    expect(() => resolveTrustedOrigin({ requestUrl: "http://localhost:3000/api", originHeader: "http://localhost:3000" })).toThrow(TrustedOriginConfigError);
    expect(resolveTrustedOrigin({ configuredOrigin: "http://localhost:3000", requestUrl: "http://localhost:3000/api", originHeader: "http://localhost:3000" })).toBe("http://localhost:3000");
  });

  it("accepts only a configured member of an explicit host allowlist", () => {
    const configured = "https://app-a.example, https://app-b.example";
    expect(resolveTrustedOrigin({ configuredOrigin: configured, requestUrl: "https://internal.example/api", originHeader: "https://app-b.example" })).toBe("https://app-b.example");
    expect(() => resolveTrustedOrigin({ configuredOrigin: configured, requestUrl: "https://internal.example/api", originHeader: "https://other.example" })).toThrow("origin mismatch");
  });

  it("requires an Origin header for configured deployments", () => {
    expect(() => resolveTrustedOrigin({ configuredOrigin: "https://app.example", requestUrl: "http://internal:3000/api", originHeader: null })).toThrow("origin mismatch");
  });

  it("reports a malformed or missing deployment setting as a configuration error, not a mismatch", () => {
    expect(() => resolveTrustedOrigin({ configuredOrigin: "app.example", requestUrl: "https://app.example/api", originHeader: "https://app.example" })).toThrow(TrustedOriginConfigError);
    expect(() => resolveTrustedOrigin({ requestUrl: "https://app.example/api", originHeader: "https://app.example" })).toThrow(TrustedOriginConfigError);
  });

  it("maps a configuration error to 503 and everything else to 403", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((originFailure(new TrustedOriginConfigError("bad"), "req-1")).status).toBe(503);
    expect(log).toHaveBeenCalledOnce();
    expect((originFailure(new Error("Request origin mismatch"), "req-2")).status).toBe(403);
    log.mockRestore();
  });
});
