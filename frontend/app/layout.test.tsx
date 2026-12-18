import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ host: "veilpass.dev" }));
vi.mock("next/headers", () => ({ headers: async () => new Headers({ host: mocks.host }) }));
vi.mock("next/font/local", () => ({ default: ({ variable }: { variable: string }) => ({ variable: `${variable.slice(2)}-class` }) }));
vi.mock("@/components/motion/route-transition", () => ({ RouteTransition: ({ children }: { children: React.ReactNode }) => <div data-testid="route-transition">{children}</div> }));
vi.mock("@/components/site-header", () => ({ SiteHeader: () => <header>VeilPass header</header> }));
vi.mock("@/components/ui/tooltip", () => ({ TooltipProvider: ({ children }: { children: React.ReactNode }) => <div data-testid="tooltip-provider">{children}</div> }));

import RootLayout, { generateMetadata, viewport } from "./layout";

describe("root app layout", () => {
  it("sets the expected metadata and theme", async () => {
    mocks.host = "veilpass.dev";
    const metadata = await generateMetadata();
    expect(metadata.applicationName).toBe("VeilPass");
    expect(metadata.manifest).toBe("/manifest.webmanifest");
    expect(metadata.title).toMatchObject({ template: "%s | VeilPass" });
    expect(viewport.themeColor).toBe("#0B0F0E");
  });

  it("names the network in tab titles on a service origin", async () => {
    mocks.host = "login.veilpass.dev";
    expect((await generateMetadata()).title).toMatchObject({ template: "%s (Testnet) | VeilPass" });
  });

  it("wraps content in shared navigation, tooltip and transition providers", async () => {
    const tree = await RootLayout({ children: <p>Page content</p> });
    const html = renderToStaticMarkup(tree);
    expect(html).toContain('<html lang="en" class="font-plex-sans-class font-plex-mono-class font-newsreader-class h-full antialiased"');
    expect(html).toContain("VeilPass header");
    expect(html).toContain("Page content");
  });

  it("leaves the VeilPass navigation off the demo apps, which stand in for someone else's site", async () => {
    mocks.host = "app-a.localhost:3000";
    const html = renderToStaticMarkup(await RootLayout({ children: <p>Page content</p> }));
    expect(html).not.toContain("VeilPass header");
    expect(html).toContain("Page content");
  });
});
