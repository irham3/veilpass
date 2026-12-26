import { describe, expect, it, vi } from "vitest";

import { createContentSecurityPolicy, popupOpenerHeaders, securityHeaders, strictTransportSecurityHeaders } from "./headers";

describe("security headers", () => {
  it("uses a request nonce and forbids unsafe inline production scripts", () => {
    const policy = createContentSecurityPolicy("nonce-value", false);

    expect(policy).toContain("script-src 'self' 'nonce-nonce-value' 'strict-dynamic'");
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).toMatch(/style-src 'self' 'nonce-nonce-value' 'unsafe-hashes' 'sha256-[^']+' 'sha256-[^']+'(;|$)/);
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("connect-src 'self' data: https://soroban-testnet.stellar.org https://horizon-testnet.stellar.org https://friendbot.stellar.org https://crs.aztec-cdn.foundation https://crs.aztec-labs.com");
    expect(policy).not.toContain("connect-src *");
  });

  it("does not let a Mainnet page reach the Testnet faucet", () => {
    vi.stubEnv("NEXT_PUBLIC_STELLAR_NETWORK", "PUBLIC");
    vi.stubEnv("NEXT_PUBLIC_STELLAR_RPC_URL", "https://rpc.example");
    expect(createContentSecurityPolicy("nonce-value", false)).toContain("connect-src 'self' data: https://rpc.example https://horizon.stellar.org https://crs.aztec-cdn.foundation");
    vi.unstubAllEnvs();
  });

  it("allows the development-only eval and inline style escape hatches", () => {
    const policy = createContentSecurityPolicy("dev-nonce", true);

    expect(policy).toContain("script-src 'self' 'nonce-dev-nonce' 'strict-dynamic' 'wasm-unsafe-eval' 'unsafe-eval'");
    expect(policy).toMatch(/style-src 'self' 'nonce-dev-nonce' 'unsafe-hashes' .* 'unsafe-inline'/);
  });

  it("locks down referrers and unused device APIs", () => {
    expect(securityHeaders).toEqual(
      expect.arrayContaining([
        { key: "Referrer-Policy", value: "no-referrer" },
        expect.objectContaining({ key: "Permissions-Policy" }),
        { key: "X-Content-Type-Options", value: "nosniff" },
      ]),
    );
  });

  it("keeps the exact-origin popup channel connected to its host opener", () => {
    expect(popupOpenerHeaders).toEqual([
      { key: "Cross-Origin-Opener-Policy", value: "unsafe-none" },
    ]);
    expect(securityHeaders).toContainEqual({
      key: "Cross-Origin-Opener-Policy",
      value: "same-origin-allow-popups",
    });
  });

  it("sends HSTS only in production and never with includeSubDomains", () => {
    const production = strictTransportSecurityHeaders("production");
    expect(production).toEqual([{ key: "Strict-Transport-Security", value: "max-age=63072000" }]);
    expect(production[0]?.value).not.toContain("includeSubDomains");
    expect(strictTransportSecurityHeaders("development")).toEqual([]);
    expect(strictTransportSecurityHeaders("test")).toEqual([]);
  });
});
