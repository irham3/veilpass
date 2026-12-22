// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/") }));
vi.mock("next/navigation", () => ({ usePathname }));

import { githubRepoUrl, publicAppLinks } from "@/lib/public-app-links";
import { SiteFooter } from "./site-footer";

describe("SiteFooter", () => {
  it("lists the product, demo sites and reference pages", () => {
    render(<SiteFooter />);
    expect(screen.getByRole("link", { name: "App A" })).toHaveAttribute("href", publicAppLinks.appA);
    expect(screen.getByRole("link", { name: "Identity limits" })).toHaveAttribute("href", "/docs/identity");
    expect(screen.getByRole("link", { name: /GitHub/ })).toHaveAttribute("href", githubRepoUrl);
  });

  it.each(["/login", "/host/app-a"])("stays out of %s", (path) => {
    usePathname.mockReturnValueOnce(path);
    const { container } = render(<SiteFooter />);
    expect(container).toBeEmptyDOMElement();
  });
});
