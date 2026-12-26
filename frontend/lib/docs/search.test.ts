import { describe, expect, it } from "vitest";

import { docPath, docs, sectionId } from "./content";
import { searchDocs } from "./search";

describe("docs search", () => {
  it("finds a word in the text and puts heading matches first", () => {
    expect(searchDocs("nullifier").length).toBeGreaterThan(1);
    expect(searchDocs("Gate on XLM")[0]).toEqual({ href: "/docs/networks#gate-on-xlm", page: "Testnet and Mainnet", heading: "Gate on XLM" });
  });

  it("needs every word and returns nothing for an empty query", () => {
    expect(searchDocs("POPUP_BLOCKED").map((hit) => hit.page)).toContain("Troubleshooting");
    expect(searchDocs("nullifier zebra")).toEqual([]);
    expect(searchDocs("  ")).toEqual([]);
  });

  it("keeps internal links in the docs pointed at real pages", () => {
    const targets = new Set(Object.entries(docs).flatMap(([slug, page]) => [docPath(slug), ...page.sections.map((section) => `${docPath(slug)}#${sectionId(section.heading)}`)]));
    const links = Object.values(docs).flatMap((page) => page.sections.flatMap((section) => section.links ?? [])).filter((link) => link.href.startsWith("/"));
    for (const link of links) expect(targets, link.label).toContain(link.href);
  });
});
