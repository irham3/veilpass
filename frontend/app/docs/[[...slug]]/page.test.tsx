import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import DocsPage, { generateMetadata, generateStaticParams } from "./page";

describe("documentation article route", () => {
  it("lists valid static routes and generates canonical metadata for a topic", async () => {
    expect(generateStaticParams().some(({ slug }) => slug?.[0] === "privacy")).toBe(true);
    const metadata = await generateMetadata({ params: Promise.resolve({ slug: ["quickstart"] }) });
    expect(metadata.title).toBeTruthy();
    expect(metadata.alternates?.canonical).toBe("/docs/quickstart");
    expect(metadata.openGraph?.images).toBeTruthy();
  });

  it("renders the overview article and topic code samples", async () => {
    const overview = await DocsPage({ params: Promise.resolve({}) });
    const overviewHtml = renderToStaticMarkup(overview);
    expect(overviewHtml).toContain("VeilPass");
    expect(overviewHtml).toContain("https://www.npmjs.com/package/@veilpass/sdk");
    expect(overviewHtml).toContain('rel="noopener noreferrer"');
    const topic = await DocsPage({ params: Promise.resolve({ slug: ["client"] }) });
    const html = renderToStaticMarkup(topic);
    expect(html).toContain("Client SDK");
    expect(html).toContain("<pre");
    expect(html).toContain("Copy</button>");
  });

  it("renders lists, links between pages, and an edit link to the file the page lives in", async () => {
    const quickstart = renderToStaticMarkup(await DocsPage({ params: Promise.resolve({ slug: ["quickstart"] }) }));
    expect(quickstart).toContain("<li>Node 22.12 or newer</li>");
    expect(quickstart).toContain('href="/docs/enrollment"');
    expect(quickstart).toContain("/edit/master/frontend/lib/docs/guides.ts");
    const client = renderToStaticMarkup(await DocsPage({ params: Promise.resolve({ slug: ["client"] }) }));
    expect(client).toContain("/edit/master/frontend/lib/docs/content.ts");
  });

  it("returns empty metadata for an unknown topic and rejects invalid routes", async () => {
    expect(await generateMetadata({ params: Promise.resolve({ slug: ["missing-topic"] }) })).toEqual({});
    await expect(DocsPage({ params: Promise.resolve({ slug: ["client", "extra"] }) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
    await expect(DocsPage({ params: Promise.resolve({ slug: ["missing-topic"] }) })).rejects.toMatchObject({ digest: "NEXT_HTTP_ERROR_FALLBACK;404" });
  });

  it("creates overview metadata when the optional catch-all slug is absent", async () => {
    const metadata = await generateMetadata({ params: Promise.resolve({}) });
    expect(metadata.title).toBeTruthy();
    expect(metadata.alternates?.canonical).toBe("/docs");
  });
});
