import { afterEach, describe, expect, it, vi } from "vitest";

import { sessionCookieName, sessionCookieSecure } from "./session-cookie";

describe("session cookie", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("uses the Secure __Host- name only in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect([sessionCookieName(), sessionCookieSecure()]).toEqual(["__Host-vp_session", true]);
    vi.stubEnv("NODE_ENV", "development");
    expect([sessionCookieName(), sessionCookieSecure()]).toEqual(["vp_session", false]);
  });
});
