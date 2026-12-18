import { describe, expect, it, vi } from "vitest";

import { isDemoHost, isServiceHost, publicAppLinks } from "./public-app-links";

describe("isDemoHost", () => {
  it.each([["app-a.localhost:3000", true], [new URL(publicAppLinks.appB).host, true], ["login.veilpass.dev", false], ["app-a.veilpass.dev.evil.example", false], [null, false]])("%s is %s", (host, expected) => {
    expect(isDemoHost(host)).toBe(expected);
  });
});

describe("isServiceHost", () => {
  it("names the network everywhere but the shared home", () => {
    expect(isServiceHost(new URL(publicAppLinks.home).host)).toBe(false);
    expect(isServiceHost("login-mainnet.veilpass.dev")).toBe(true);
    expect(isServiceHost(null)).toBe(false);
  });
});

describe("peerNetworkLinks", () => {
  it("is empty by default and trims a configured origin", async () => {
    const { peerNetworkLinks } = await import("./public-app-links");
    expect(peerNetworkLinks.login).toBeNull();

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_PEER_LOGIN_ORIGIN", "https://login-mainnet.veilpass.dev/");
    const reloaded = await import("./public-app-links");
    expect(reloaded.peerNetworkLinks.login).toBe("https://login-mainnet.veilpass.dev");
    vi.unstubAllEnvs();
  });
});
