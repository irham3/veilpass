import { describe, expect, it } from "vitest";

import { minimizeAnalyticsEvent } from "./site-analytics";

describe("minimizeAnalyticsEvent", () => {
  it("drops the query string and fragment", () => {
    expect(
      minimizeAnalyticsEvent({ type: "pageview", url: "https://veilpass.dev/docs/quickstart?challenge=abc#proof" }),
    ).toEqual({ type: "pageview", url: "https://veilpass.dev/docs/quickstart" });
  });

  it("never sends the hosted login popup", () => {
    expect(minimizeAnalyticsEvent({ type: "pageview", url: "https://veilpass.dev/login?origin=x" })).toBeNull();
    expect(minimizeAnalyticsEvent({ type: "pageview", url: "https://veilpass.dev/login/callback" })).toBeNull();
    expect(minimizeAnalyticsEvent({ type: "pageview", url: "https://veilpass.dev/loginx" })).not.toBeNull();
  });

  it("drops events whose URL cannot be parsed", () => {
    expect(minimizeAnalyticsEvent({ type: "pageview", url: "/docs?challenge=abc" })).toBeNull();
  });
});
