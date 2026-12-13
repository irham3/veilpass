import { describe, expect, it } from "vitest";

import { isDemoHost, publicAppLinks } from "./public-app-links";

describe("isDemoHost", () => {
  it.each([["app-a.localhost:3000", true], [new URL(publicAppLinks.appB).host, true], ["login.veilpass.dev", false], ["app-a.veilpass.dev.evil.example", false], [null, false]])("%s is %s", (host, expected) => {
    expect(isDemoHost(host)).toBe(expected);
  });
});
