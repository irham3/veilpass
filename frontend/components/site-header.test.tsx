// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { demoGuideUrl, githubRepoUrl, publicAppLinks } from "@/lib/public-app-links";

const { usePathname } = vi.hoisted(() => ({ usePathname: vi.fn(() => "/") }));
vi.mock("next/navigation", () => ({ usePathname }));
vi.mock("@/lib/public-app-links", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/public-app-links")>()),
  peerNetworkLinks: { login: "https://login-mainnet.veilpass.dev", appA: null, appB: null },
}));

import { SiteHeader } from "./site-header";

describe("SiteHeader", () => {
  it("keeps the product navigation concise and sends visitors to the dedicated origins", () => {
    render(<SiteHeader />);

    expect(screen.getByRole("link", { name: "VeilPass home" })).toHaveAttribute("href", publicAppLinks.home);
    expect(screen.getAllByRole("link", { name: "Docs" })[0]).toHaveAttribute("href", `${publicAppLinks.home}/docs`);
    expect(screen.getByRole("link", { name: "How it works" })).toHaveAttribute("href", `${publicAppLinks.home}/#apps`);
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

  it("names the network and links to the same page on the other network only on service origins", () => {
    usePathname.mockReturnValue("/dashboard/enroll");
    const { unmount } = render(<SiteHeader serviceHost />);

    expect(screen.getByRole("link", { name: "Gate dashboard" })).toHaveAttribute("href", `${publicAppLinks.login}/dashboard`);

    expect(screen.getByText("Testnet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Switch to Mainnet" })[0]).toHaveAttribute("href", "https://login-mainnet.veilpass.dev/dashboard/enroll");
    unmount();

    render(<SiteHeader />);
    expect(screen.queryByText("Testnet")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Switch to Mainnet" })).not.toBeInTheDocument();
    usePathname.mockReturnValue("/");
  });

  it("stays out of the login window", () => {
    usePathname.mockReturnValueOnce("/login");
    const { container } = render(<SiteHeader />);

    expect(container).toBeEmptyDOMElement();
  });
});
