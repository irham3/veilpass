// @vitest-environment jsdom

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Trigger = { onEnter?: () => void; toggleClass?: string; trigger?: unknown };

const fx = vi.hoisted(() => ({
  to: vi.fn((_target: unknown, vars: { onComplete?: () => void }) => vars.onComplete?.()),
  set: vi.fn(),
  timelineTo: vi.fn(),
  delayedCall: vi.fn((_delay: number, callback: () => void) => callback()),
  create: vi.fn<(config: Trigger) => void>(),
  animate: vi.fn(),
  createDrawable: vi.fn((targets: NodeListOf<Element>) => [...targets]),
  scrambleText: vi.fn(() => "scramble"),
  stagger: vi.fn(() => "stagger"),
}));

vi.mock("@gsap/react", async () => {
  const react = await import("react");
  return {
    useGSAP: (callback: () => void, config?: { dependencies?: unknown[] }) => react.useLayoutEffect(callback, config?.dependencies ?? []),
  };
});
vi.mock("gsap", () => {
  const timeline = { to: (...args: unknown[]) => { fx.timelineTo(...args); return timeline; } };
  return {
    default: {
      registerPlugin: vi.fn(),
      to: fx.to,
      set: fx.set,
      timeline: () => timeline,
      delayedCall: fx.delayedCall,
      utils: { toArray: (selector: string) => [...document.querySelectorAll(selector)] },
    },
  };
});
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: { create: fx.create } }));
vi.mock("animejs", () => ({
  animate: fx.animate,
  scrambleText: fx.scrambleText,
  stagger: fx.stagger,
  svg: { createDrawable: fx.createDrawable },
}));

import { prefersReducedMotion, scrambleIn } from "@/components/motion/motion-helpers";

import { EnrollmentSteps } from "./enrollment-steps";
import { HostDocument } from "./host-document";
import { TwoAppDiagram } from "./two-app-diagram";

function reducedMotion(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
}

function enterTrigger(index = 0) {
  act(() => fx.create.mock.calls[index][0].onEnter!());
}

beforeEach(() => reducedMotion(false));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("motion helpers", () => {
  it("reads the reduced-motion preference and scrambles an element into its own text", () => {
    reducedMotion(true);
    expect(prefersReducedMotion()).toBe(true);

    const element = document.createElement("span");
    scrambleIn(element);
    scrambleIn(element, 240);
    expect(fx.scrambleText).toHaveBeenCalledWith({ chars: "a-z0-9" });
    expect(fx.animate).toHaveBeenNthCalledWith(1, element, { innerHTML: "scramble", delay: 0 });
    expect(fx.animate).toHaveBeenNthCalledWith(2, element, { innerHTML: "scramble", delay: 240 });
  });
});

describe("HostDocument", () => {
  it("redacts the wallet address on scroll, then lets the visitor switch back and forth", () => {
    render(<HostDocument />);
    const payload = screen.getByTestId("hero-payload");
    expect(payload).toHaveTextContent("walletAddress");
    expect(payload).toHaveTextContent("GBRP…6K2P");
    expect(screen.getByRole("button", { name: "Wallet login" })).toHaveAttribute("aria-pressed", "true");

    enterTrigger();
    expect(fx.delayedCall).toHaveBeenCalledWith(0.9, expect.any(Function));
    expect(fx.to).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ scaleX: 1, duration: 0.45 }));
    expect(payload).not.toHaveTextContent("walletAddress");
    expect(payload).not.toHaveTextContent("GBRP");
    expect(payload).toHaveTextContent("vp_appA_72f1");
    expect(payload).toHaveTextContent("Scoped to members.example.test");
    expect(fx.animate).toHaveBeenCalledTimes(3);
    expect(fx.timelineTo).toHaveBeenCalledWith("[data-reveal]", { autoAlpha: 1 }, "+=0.15");

    fireEvent.click(screen.getByRole("button", { name: "Wallet login" }));
    expect(payload).toHaveTextContent("walletAddress");
    expect(fx.timelineTo).toHaveBeenLastCalledWith("[data-reveal]", { autoAlpha: 0 }, 0);

    fireEvent.click(screen.getByRole("button", { name: "VeilPass login" }));
    expect(screen.getByRole("button", { name: "VeilPass login" })).toHaveAttribute("aria-pressed", "true");
  });

  it("respects a visitor's own choice and reduced motion", () => {
    reducedMotion(true);
    render(<HostDocument />);
    const payload = screen.getByTestId("hero-payload");

    fireEvent.click(screen.getByRole("button", { name: "Wallet login" }));
    enterTrigger();
    expect(fx.delayedCall).toHaveBeenCalledWith(0, expect.any(Function));
    expect(payload).toHaveTextContent("walletAddress");

    fireEvent.click(screen.getByRole("button", { name: "VeilPass login" }));
    expect(fx.to).toHaveBeenCalledWith(expect.any(HTMLElement), expect.objectContaining({ duration: 0 }));
    expect(payload).toHaveTextContent("vp_appA_72f1");
    expect(fx.animate).not.toHaveBeenCalled();
  });
});

describe("TwoAppDiagram", () => {
  it("draws the wires and scrambles both IDs once the diagram is reached", () => {
    render(<TwoAppDiagram />);
    expect(screen.getByRole("figure", { name: /different private ID/ })).toHaveTextContent("vp_appB_19c4");
    expect(fx.createDrawable).toHaveBeenCalledOnce();
    expect(fx.animate).toHaveBeenCalledWith(expect.any(Array), { draw: "0 0", duration: 0 });

    enterTrigger();
    expect(fx.animate).toHaveBeenCalledWith(expect.any(Array), expect.objectContaining({ draw: ["0 0", "0 1"], delay: "stagger" }));
    expect(fx.animate).toHaveBeenCalledWith(expect.any(HTMLElement), { innerHTML: "scramble", delay: 920 });
  });

  it("leaves the finished diagram alone under reduced motion", () => {
    reducedMotion(true);
    render(<TwoAppDiagram />);
    expect(fx.createDrawable).not.toHaveBeenCalled();
    expect(fx.create).not.toHaveBeenCalled();
  });
});

describe("EnrollmentSteps", () => {
  it("scrubs the rail and marks each step as it is reached", () => {
    render(<EnrollmentSteps />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    expect(fx.to).toHaveBeenCalledWith("[data-rail-fill]", expect.objectContaining({ scaleY: 1, scrollTrigger: expect.objectContaining({ scrub: true }) }));
    expect(fx.create).toHaveBeenCalledTimes(4);
    expect(fx.create.mock.calls[0][0]).toEqual(expect.objectContaining({ toggleClass: "is-on" }));
  });

  it("shows every step as reached under reduced motion", () => {
    reducedMotion(true);
    render(<EnrollmentSteps />);
    expect(fx.set).toHaveBeenCalledWith("[data-rail-fill]", { scaleY: 1 });
    for (const step of screen.getAllByRole("listitem")) expect(step).toHaveClass("is-on");
  });
});
