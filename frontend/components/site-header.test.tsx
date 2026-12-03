// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { githubRepoUrl, publicAppLinks } from "@/lib/public-app-links";

import { SiteHeader } from "./site-header";

describe("SiteHeader", () => {
  it("keeps the product navigation concise and sends visitors to the dedicated origins", () => {
    render(<SiteHeader />);

    expect(screen.queryByText("Live apps")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "VeilPass home" })).toHaveAttribute("href", publicAppLinks.home);
    expect(screen.getAllByRole("link", { name: "What hosts see" })[0]).toHaveAttribute("href", `${publicAppLinks.home}/#host`);
    expect(screen.getAllByRole("link", { name: "Two-app demo" })[0]).toHaveAttribute("href", `${publicAppLinks.home}/#two-app-demo`);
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

  it("keeps the enrollment call to action stable on every route", () => {
    render(<SiteHeader />);

    for (const link of screen.getAllByRole("link", { name: /Enroll/ })) {
      expect(link).toHaveAttribute("href", `${publicAppLinks.login}/dashboard/enroll`);
    }
    expect(screen.getByRole("link", { name: "Enroll with Freighter" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Open App A" })).not.toBeInTheDocument();
  });
});
