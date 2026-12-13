// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { demoGuideUrl, githubRepoUrl, publicAppLinks } from "@/lib/public-app-links";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/") }));
vi.mock("next/navigation", () => ({ usePathname }));

import { SiteHeader } from "./site-header";

describe("SiteHeader", () => {
  it("keeps the product navigation concise and sends visitors to the dedicated origins", () => {
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "VeilPass home" })).toHaveAttribute("href", publicAppLinks.home);
    expect(screen.getAllByRole("link", { name: "Docs" })[0]).toHaveAttribute("href", `${publicAppLinks.home}/docs`);
    expect(screen.getAllByRole("link", { name: "Gate dashboard" })[0]).toHaveAttribute("href", `${publicAppLinks.login}/dashboard`);
  });

  it("links the open-source repository", () => {
    render(<SiteHeader />);

    expect(screen.getAllByRole("link", { name: "GitHub" })[0]).toHaveAttribute("href", githubRepoUrl);
  });

  it("renders the wordmark as text instead of an image with an embedded font", () => {
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "VeilPass home" })).toHaveTextContent("VeilPass");
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
  });

  it("sends every route to the one guided demo", () => {
    render(<SiteHeader />);

    expect(screen.getAllByRole("link", { name: "Try the demo" })[0]).toHaveAttribute("href", demoGuideUrl);
  });

  it("stays out of the login window", () => {
    usePathname.mockReturnValueOnce("/login");
    const { container } = render(<SiteHeader />);

    expect(container).toBeEmptyDOMElement();
  });
});
