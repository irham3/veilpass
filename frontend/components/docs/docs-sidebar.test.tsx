// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { usePathname, useReducedMotion, animate } = vi.hoisted(() => ({ usePathname: vi.fn(), useReducedMotion: vi.fn(), animate: vi.fn() }));
vi.mock("motion/react", () => ({ useReducedMotion, useAnimate: () => [{ current: null }, animate] }));
vi.mock("next/navigation", () => ({ usePathname }));
vi.mock("next/link", () => ({ default: ({ href, children, onClick, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props} onClick={(event) => { event.preventDefault(); onClick?.(event); }}>{children}</a> }));

import { DocsSidebar } from "./docs-sidebar";

describe("documentation sidebar", () => {
  afterEach(cleanup);
  beforeEach(() => usePathname.mockReturnValue("/docs/privacy"));

  it("marks the active article and closes the mobile menu after navigation", () => {
    const { container } = render(<DocsSidebar />);
    expect(screen.getAllByRole("link", { name: "Privacy model" })[0]?.getAttribute("aria-current")).toBe("page");
    const details = container.querySelector("details") as HTMLDetailsElement;
    details.setAttribute("open", "");
    fireEvent.click(screen.getAllByRole("link", { name: "Threat model" })[0]!);
    expect(details.hasAttribute("open")).toBe(false);
  });

  it("shows the overview label for an unmatched path", () => {
    usePathname.mockReturnValue("/docs/unknown");
    render(<DocsSidebar />);
    expect(screen.getByText(/Browse documentation/).textContent).toContain("Overview");
  });

  it("lists the open page's sections, marks the one being read, and skips motion on request", async () => {
    useReducedMotion.mockReturnValue(true);
    animate.mockClear();
    render(<DocsSidebar />);
    const first = screen.getAllByRole("link", { name: "What is hidden" })[0]!;
    expect(first.getAttribute("href")).toBe("#what-is-hidden");
    await waitFor(() => expect(first.getAttribute("aria-current")).toBe("location"));
    expect(animate).not.toHaveBeenCalled();
  });
});
