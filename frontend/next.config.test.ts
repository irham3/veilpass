import { afterEach, describe, expect, it, vi } from "vitest";

import config from "./next.config";

afterEach(() => vi.unstubAllEnvs());

describe("Next runtime configuration", () => {
  it("keeps package transpilation and threaded proof WASM in production traces", async () => {
    expect(config.poweredByHeader).toBe(false);
    expect(config.transpilePackages).toContain("@veilpass/sdk");
    expect(config.serverExternalPackages).toContain("@aztec/bb.js");
    expect(config.outputFileTracingIncludes?.["/*"]).toContain("./node_modules/@aztec/bb.js/dest/node/barretenberg_wasm/**");
  });

  it("routes only the two controlled hostnames and installs hardened headers", async () => {
    const rewrites = await config.rewrites?.();
    const hosts = rewrites && "beforeFiles" in rewrites && rewrites.beforeFiles ? rewrites.beforeFiles : [];
    expect(hosts).toHaveLength(4);
    expect(hosts.map((rule) => rule.destination)).toEqual(["/host/app-a", "/host/app-a", "/host/app-b", "/host/app-b"]);
    const headers = await config.headers?.();
    expect(headers?.map((rule) => rule.source)).toEqual(["/:path*", "/login", "/dashboard/enroll"]);
    expect(headers?.[0]?.headers.some((header) => header.key === "X-Content-Type-Options" && header.value === "nosniff")).toBe(true);
  });

  it("adds HSTS to every path only in production", async () => {
    const hasHsts = async () => (await config.headers?.())?.[0]?.headers.some((header) => header.key === "Strict-Transport-Security");
    expect(await hasHsts()).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(await hasHsts()).toBe(true);
  });

  it("sends a dedicated login origin's root to enrollment, but not a host it shares with home", async () => {
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_LOGIN_ORIGIN", "https://login-mainnet.veilpass.dev");
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_HOME_ORIGIN", "https://veilpass.dev");
    vi.resetModules();
    expect(await (await import("./next.config")).default.redirects?.()).toEqual([
      { source: "/", has: [{ type: "host", value: "login-mainnet\\.veilpass\\.dev" }], destination: "/dashboard/enroll", permanent: false },
    ]);

    vi.stubEnv("NEXT_PUBLIC_VEILPASS_HOME_ORIGIN", "https://login-mainnet.veilpass.dev");
    vi.resetModules();
    expect(await (await import("./next.config")).default.redirects?.()).toEqual([]);
  });

  it("serves the demo hosts on the origins this deployment declares", async () => {
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_APP_A_ORIGIN", "https://app-a-mainnet.veilpass.dev");
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_APP_B_ORIGIN", "");
    vi.resetModules();
    const { default: deployed } = await import("./next.config");
    expect(await deployed.rewrites?.()).toMatchObject({
      beforeFiles: expect.arrayContaining([
        { source: "/", has: [{ type: "host", value: "app-a-mainnet\\.veilpass\\.dev" }], destination: "/host/app-a" },
        { source: "/", has: [{ type: "host", value: "app-b-testnet\\.veilpass\\.dev" }], destination: "/host/app-b" },
      ]),
    });
  });
});
