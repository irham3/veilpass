import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Home from "./page";

describe("landing page", () => {
  it("renders the developer entry point, privacy framing, docs links, and valid structured data", () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toContain("<span>Prove access</span> <span>Keep the wallet private</span>");
    expect(html).toContain('data-testid="success-response"');
    expect(html).toContain('href="/docs/privacy"');
    const jsonLd = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1];
    expect(jsonLd).toBeTruthy();
    const [organization, application] = JSON.parse(jsonLd!) as Array<Record<string, unknown>>;
    expect(organization["@type"]).toBe("Organization");
    expect(application.featureList).not.toContain("Stellar Testnet gate registry");
    expect(html).toContain("VeilPass itself sees the address at enrollment");
    expect(html).not.toContain("Soroban gate deployed on Stellar Testnet");
  });
});
