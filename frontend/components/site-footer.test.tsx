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

  it("links to enrollment on the other network when there is one", async () => {
    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_VEILPASS_PEER_LOGIN_ORIGIN", "https://login-mainnet.test");
    const { SiteFooter: Reloaded } = await import("./site-footer");
    render(<Reloaded />);
    expect(screen.getByRole("link", { name: "Enroll on Mainnet" })).toHaveAttribute("href", "https://login-mainnet.test/dashboard/enroll");
    vi.unstubAllEnvs();
  });

  it.each(["/login", "/host/app-a"])("stays out of %s", (path) => {
    usePathname.mockReturnValueOnce(path);
    const { container } = render(<SiteFooter />);
    expect(container).toBeEmptyDOMElement();
  });
});
