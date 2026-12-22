// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

type Split = { lines: Element[]; revert: () => void };
type SplitOptions = { onSplit: (split: Split) => { onComplete: () => void } };
type Zone = { onToggle: (state: { isActive: boolean }) => void; start: () => string; end: () => string };

const spies = vi.hoisted(() => ({ from: vi.fn((_: unknown, options: unknown) => options), to: vi.fn(), set: vi.fn(), revert: vi.fn() }));
const zones = vi.hoisted((): Zone[] => []);
vi.mock("gsap", () => ({ default: { registerPlugin: vi.fn(), from: spies.from, to: spies.to, set: spies.set, utils: { toArray: (selector: string) => [...document.querySelectorAll(selector)] } } }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: {
  batch: (selector: string, options: { onEnter: (blocks: Element[]) => void }) => options.onEnter([...document.querySelectorAll(selector)]),
  create: (zone: Zone) => { zones.push(zone); },
} }));
vi.mock("gsap/SplitText", () => ({ SplitText: { create: (title: Element, options: SplitOptions) => {
  const split = { lines: [title], revert: spies.revert };
  options.onSplit(split).onComplete();
  return split;
} } }));
vi.mock("@gsap/react", async () => {
  const { useEffect, useRef } = await import("react");
  return { useGSAP: (run: () => void | (() => void)) => { const once = useRef(run); useEffect(() => once.current(), []); } };
});

import { HeaderTone } from "./header-tone";
import { Reveals } from "./reveals";

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); zones.length = 0; });

const page = <main><h2 data-reveal="title">Title</h2><p data-reveal="feed">Text</p></main>;

describe("Reveals", () => {
  it("feeds titles and blocks in, and puts the heading back once it is shown", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { unmount } = render(<>{page}<Reveals /></>);
    expect(spies.from).toHaveBeenCalledWith([screen.getByRole("heading")], expect.anything());
    expect(spies.to).toHaveBeenCalledWith([screen.getByText("Text")], expect.anything());
    expect(spies.revert).toHaveBeenCalledTimes(1);
    unmount();
    expect(spies.revert).toHaveBeenCalledTimes(2);
  });

  it("hides nothing when motion is reduced", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<>{page}<Reveals /></>);
    expect(spies.set).not.toHaveBeenCalled();
    expect(spies.from).not.toHaveBeenCalled();
  });
});

describe("HeaderTone", () => {
  it("gives the header the colour of the section under it and resets it on leaving", () => {
    const { rerender } = render(<><header className="site-header" /><main><section className="apps on-light" /></main><HeaderTone /></>);
    const header = document.querySelector("header");
    expect([zones[0].start(), zones[0].end()]).toEqual(["top 0px", "bottom 0px"]);
    zones[0].onToggle({ isActive: false });
    expect(header).not.toHaveAttribute("data-over");
    zones[0].onToggle({ isActive: true });
    expect(header).toHaveAttribute("data-over", "light");
    rerender(<><header className="site-header" /><main /></>);
    expect(header).not.toHaveAttribute("data-over");
  });

  it("does nothing on a page without the header", () => {
    render(<main><section className="on-dark" /><HeaderTone /></main>);
    expect(zones).toHaveLength(0);
  });
});
