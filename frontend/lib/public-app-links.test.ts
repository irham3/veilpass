import { describe, expect, it, vi } from "vitest";

import { appLinksFor, isDemoHost, isServiceHost, loginHostnames, publicAppLinks } from "./public-app-links";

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

describe("appLinksFor", () => {
  it("keeps a visitor on the earlier names there and on the current names elsewhere", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_EARLIER_LOGIN_ORIGIN", "https://login.veilpass.dev");
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_EARLIER_APP_A_ORIGIN", "https://app-a.veilpass.dev");
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_EARLIER_APP_B_ORIGIN", "https://app-b.veilpass.dev");
    const links = await import("./public-app-links");
    expect(links.appLinksFor("app-a.veilpass.dev:443").login).toBe("https://login.veilpass.dev");
    expect(links.appLinksFor("app-a-testnet.veilpass.dev")).toBe(links.publicAppLinks);
    expect(links.appLinksFor(null)).toBe(links.publicAppLinks);
    expect(links.isDemoHost("app-a.veilpass.dev")).toBe(true);
    expect(links.loginHostnames).toEqual([new URL(links.publicAppLinks.login).hostname, "login.veilpass.dev"]);
    vi.unstubAllEnvs();
  });

  it("uses the current names when no earlier ones are configured", () => {
    expect(appLinksFor("app-a.veilpass.dev")).toBe(publicAppLinks);
    expect(loginHostnames).toHaveLength(1);
  });
});
