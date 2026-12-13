import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { enrollmentUrl, publicAppLinks } from "@/lib/public-app-links";

import DemoPage, { metadata } from "./page";

describe("demo route", () => {
  it("lists the live steps in order before the labelled simulation", () => {
    const html = renderToStaticMarkup(DemoPage());
    const order = [enrollmentUrl, `"${publicAppLinks.appA}"`, `"${publicAppLinks.appB}"`, "No wallet? Try the simulation"].map((text) => html.indexOf(text));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(metadata.alternates?.canonical).toBe("/demo");
  });
});
