// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { usePathname, push } = vi.hoisted(() => ({ usePathname: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname, useRouter: () => ({ push }) }));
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

  it("shows the first page\'s label for an unmatched path", () => {
    usePathname.mockReturnValue("/docs/unknown");
    render(<DocsSidebar />);
    expect(screen.getByText(/browse documentation/).closest("summary")!.textContent).toContain("What is VeilPass");
  });

  it("lists the open page's sections and marks the one being read", async () => {
    render(<DocsSidebar />);
    const first = screen.getAllByRole("link", { name: "What is hidden" })[0]!;
    expect(first.getAttribute("href")).toBe("#what-is-hidden");
    await waitFor(() => expect(first.getAttribute("aria-current")).toBe("location"));
  });
});
