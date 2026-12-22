// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Coupons } from "./coupons";

const steps = [
  { title: "One", text: "First", action: { label: "Go one", href: "https://one.test" } },
  { title: "Two", text: "Second", action: { label: "Go two", href: "https://two.test" } },
  { title: "Three", text: "Third", action: { label: "Go three", href: "https://three.test" } },
];

afterEach(() => vi.unstubAllGlobals());

describe("Coupons", () => {
  it.each([false, true])("lists every step with its action (small screen: %s)", (small) => {
    vi.stubGlobal("matchMedia", () => ({ matches: small, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(<Coupons steps={steps} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByRole("link", { name: "Go two" })).toHaveAttribute("href", "https://two.test");
  });
});
