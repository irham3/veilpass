import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

const peer = { login: "https://login-mainnet.test", appA: "https://app-a-mainnet.test", appB: "https://app-b-mainnet.test" };

async function renderDemo(network?: string) {
  vi.resetModules();
  const { default: DemoPage, metadata } = await import("./page");
  return { html: renderToStaticMarkup(await DemoPage({ searchParams: Promise.resolve({ network }) })), metadata };
}

function withMainnetTwin() {
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_PEER_LOGIN_ORIGIN", peer.login);
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_PEER_APP_A_ORIGIN", peer.appA);
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_PEER_APP_B_ORIGIN", peer.appB);
}

afterEach(() => vi.unstubAllEnvs());

describe("demo route", () => {
  it("lists the live steps in order before the labelled simulation", async () => {
    const { html, metadata } = await renderDemo();
    const { enrollmentUrl, publicAppLinks } = await import("@/lib/public-app-links");
    const order = [enrollmentUrl, `"${publicAppLinks.appA}"`, `"${publicAppLinks.appB}"`, "No wallet? Try it here"].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(html).not.toContain("Stellar network");
    expect(metadata.alternates?.canonical).toBe("/demo");
  });

  it("sends every step to Mainnet only when Mainnet is chosen", async () => {
    withMainnetTwin();
    const mainnet = (await renderDemo("mainnet")).html;
    for (const href of [`${peer.login}/dashboard/enroll`, peer.appA, peer.appB]) expect(mainnet).toContain(`href="${href}"`);
    expect(mainnet).toContain("set to Stellar Mainnet");

    const fallback = (await renderDemo("nonsense")).html;
    expect(fallback).not.toContain(peer.appA);
    expect(fallback).toContain('href="/demo?network=mainnet"');
  });
});
