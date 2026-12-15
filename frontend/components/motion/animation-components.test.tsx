// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const animation = vi.hoisted(() => ({
  set: vi.fn(),
  to: vi.fn(),
  tickerAdd: vi.fn(),
  tickerRemove: vi.fn(),
  lagSmoothing: vi.fn(),
  update: vi.fn(),
  lenis: { raf: vi.fn(), on: vi.fn(), destroy: vi.fn(), options: undefined as unknown },
  lastObserver: undefined as FakeObserver | undefined,
}));

class FakeObserver {
  callback: IntersectionObserverCallback;
  observe = vi.fn();
  disconnect = vi.fn();
  constructor(callback: IntersectionObserverCallback) {
    this.callback = callback;
    animation.lastObserver = this;
  }
  enter(isIntersecting: boolean) {
    this.callback([{ isIntersecting } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
  }
  notifyEmpty() {
    this.callback([], this as unknown as IntersectionObserver);
  }
}

vi.mock("@gsap/react", async () => {
  const react = await import("react");
  return { useGSAP: (callback: () => void | (() => void)) => react.useLayoutEffect(callback, []) };
});
vi.mock("gsap", () => ({
  default: {
    registerPlugin: vi.fn(),
    set: animation.set,
    to: animation.to,
    ticker: { add: animation.tickerAdd, remove: animation.tickerRemove, lagSmoothing: animation.lagSmoothing },
  },
}));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: { update: animation.update } }));
vi.mock("lenis", () => ({
  default: class {
    raf = animation.lenis.raf;
    on = animation.lenis.on;
    destroy = animation.lenis.destroy;
    constructor(options: unknown) { animation.lenis.options = options; }
  },
}));

import { Reveal } from "./reveal";
import { SmoothScroll } from "./smooth-scroll";

beforeEach(() => vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false }))));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  animation.lastObserver = undefined;
});

describe("Reveal", () => {
  it.each([
    ["div", "none"],
    ["section", "short"],
    ["article", "medium"],
    ["aside", "long"],
  ] as const)("renders the %s semantic element and reveals it after intersection", (as, delay) => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    render(<Reveal as={as} delay={delay} className="custom-reveal">Accessible content</Reveal>);
    const content = screen.getByText("Accessible content");
    expect(content.tagName.toLowerCase()).toBe(as);
    expect(content).toHaveClass("reveal-motion", "custom-reveal");
    expect(animation.set).toHaveBeenCalledWith(content, { y: 18 });
    expect(animation.lastObserver?.observe).toHaveBeenCalledWith(content);
    animation.lastObserver?.notifyEmpty();
    animation.lastObserver?.enter(false);
    expect(animation.to).not.toHaveBeenCalled();
    animation.lastObserver?.enter(true);
    expect(animation.to).toHaveBeenCalledWith(content, expect.objectContaining({ y: 0, overwrite: true }));
    const tween = animation.to.mock.calls[0][1] as { delay: number; onComplete: () => void };
    expect(tween.delay).toBe(({ none: 0, short: 0.09, medium: 0.16, long: 0.24 })[delay]);
    tween.onComplete();
    expect(content).toHaveStyle({ willChange: "auto" });
    expect(animation.lastObserver?.disconnect).toHaveBeenCalled();
  });

  it("clears animation styles for reduced motion and tolerates a missing observer", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const reduced = render(<Reveal>Reduced motion content</Reveal>);
    expect(animation.set).toHaveBeenCalledWith(screen.getByText("Reduced motion content"), { clearProps: "all" });
    reduced.unmount();

    vi.unstubAllGlobals();
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    render(<Reveal>Observer unavailable content</Reveal>);
    expect(animation.set).not.toHaveBeenCalledWith(screen.getByText("Observer unavailable content"), { y: 18 });
  });
});

describe("SmoothScroll", () => {
  it("leaves native scrolling alone when reduced motion is requested", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    animation.tickerAdd.mockClear();
    render(<SmoothScroll />);
    expect(animation.tickerAdd).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("drives Lenis from the GSAP ticker, feeds ScrollTrigger, and restores the ticker on unmount", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    const { container, unmount } = render(<SmoothScroll />);
    expect(container).toBeEmptyDOMElement();
    expect(animation.lenis.options).toEqual({ autoRaf: false, anchors: true });
    expect(animation.lenis.on).toHaveBeenCalledWith("scroll", animation.update);
    expect(animation.lagSmoothing).toHaveBeenCalledWith(0);

    const tick = animation.tickerAdd.mock.calls[0][0] as (time: number) => void;
    tick(1.5);
    expect(animation.lenis.raf).toHaveBeenCalledWith(1500);

    unmount();
    expect(animation.tickerRemove).toHaveBeenCalledWith(tick);
    expect(animation.lagSmoothing).toHaveBeenLastCalledWith(500, 33);
    expect(animation.lenis.destroy).toHaveBeenCalledOnce();
  });
});
