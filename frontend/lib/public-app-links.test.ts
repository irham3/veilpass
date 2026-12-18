import { describe, expect, it } from "vitest";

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
