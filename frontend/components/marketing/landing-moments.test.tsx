// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Tween = Record<string, unknown> & { scrollTrigger?: { onRefresh?: () => void } };

const fx = vi.hoisted(() => {
  const timeline = {
    from: vi.fn(() => timeline),
    fromTo: vi.fn(() => timeline),
    to: vi.fn(() => timeline),
    call: vi.fn((callback: () => void) => { callback(); return timeline; }),
  };
  return {
    timeline,
    timelineVars: [] as Tween[],
    set: vi.fn(),
    fromTo: vi.fn(),
    revert: vi.fn(),
    splitCreate: vi.fn(() => ({ lines: ["line"], revert: fx.revert })),
    mediaAdd: vi.fn((_query: string, callback: () => void) => callback()),
    mediaRevert: vi.fn(),
    cleanups: [] as Array<() => void>,
  };
});

vi.mock("@gsap/react", async () => {
  const react = await import("react");
  return {
    useGSAP: (callback: () => void | (() => void)) => react.useLayoutEffect(() => {
      const cleanup = callback();
      if (cleanup) fx.cleanups.push(cleanup);
    }, []),
  };
});
vi.mock("gsap", () => ({
  default: {
    registerPlugin: vi.fn(),
    set: fx.set,
    fromTo: fx.fromTo,
    timeline: (vars: Tween = {}) => { fx.timelineVars.push(vars); return fx.timeline; },
    matchMedia: () => ({ add: fx.mediaAdd, revert: fx.mediaRevert }),
    utils: { toArray: (selector: string) => [...document.querySelectorAll(selector)] },
  },
}));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: {} }));
vi.mock("gsap/SplitText", () => ({ SplitText: { create: fx.splitCreate } }));

import { HeroEntrance } from "@/components/motion/hero-entrance";

import { HeroFacts, HeroFrame } from "./hero-frame";
import { RedactedWord } from "./redacted-word";
import { VeilScan } from "./veil-scan";

function reducedMotion(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({ matches })));
}

beforeEach(() => {
  vi.clearAllMocks();
  fx.timelineVars.length = 0;
  fx.cleanups.length = 0;
  reducedMotion(false);
});

afterEach(() => vi.unstubAllGlobals());

describe("HeroEntrance", () => {
  it("raises the headline line by line, then restores plain text and brings in the items", () => {
    render(<HeroEntrance><h1 data-enter-title>Title</h1><p data-enter-item>Lead</p></HeroEntrance>);
    expect(fx.splitCreate).toHaveBeenCalledWith(screen.getByText("Title"), { type: "lines", mask: "lines" });
    expect(fx.timeline.from).toHaveBeenCalledWith(["line"], expect.objectContaining({ yPercent: 110 }), 0);
    expect(fx.revert).toHaveBeenCalledOnce();
    expect(fx.timeline.from).toHaveBeenLastCalledWith(expect.any(NodeList), expect.objectContaining({ autoAlpha: 0 }), 0.3);
  });

  it("still brings in the items when there is no headline", () => {
    render(<HeroEntrance><p data-enter-item>Lead</p></HeroEntrance>);
    expect(fx.splitCreate).not.toHaveBeenCalled();
    expect(fx.timeline.from).toHaveBeenCalledOnce();
  });

  it("leaves everything in place under reduced motion", () => {
    reducedMotion(true);
    render(<HeroEntrance><h1 data-enter-title>Still</h1></HeroEntrance>);
    expect(fx.timelineVars).toHaveLength(0);
    expect(screen.getByText("Still")).toBeVisible();
  });
});

describe("VeilScan", () => {
  function table(withColumn = true) {
    return (
      <VeilScan>
        <table><thead><tr>{withColumn && <th data-veil-column>VeilPass</th>}</tr></thead>
          <tbody><tr><td><span data-veil-cell>Withheld</span></td></tr><tr><td><span data-veil-cell>eligible</span></td></tr></tbody></table>
      </VeilScan>
    );
  }

  it("runs the scan line down the column and resolves each cell in turn", () => {
    const { unmount } = render(table());
    expect(fx.mediaAdd).toHaveBeenCalledWith("(min-width: 640px) and (prefers-reduced-motion: no-preference)", expect.any(Function));
    expect(fx.timelineVars[0].scrollTrigger).toEqual(expect.objectContaining({ scrub: 0.6 }));
    expect(fx.timeline.fromTo).toHaveBeenCalledTimes(3);
    expect(fx.timeline.fromTo).toHaveBeenLastCalledWith(screen.getByText("eligible"), expect.anything(), expect.anything(), 1.25);

    fx.set.mockClear();
    fx.timelineVars[0].scrollTrigger!.onRefresh!();
    expect(fx.set).toHaveBeenCalledWith(expect.any(HTMLElement), { left: 0, width: 0 });

    unmount();
    fx.cleanups.forEach((cleanup) => cleanup());
    expect(fx.mediaRevert).toHaveBeenCalled();
  });

  it("stays a static table when the column is missing", () => {
    render(table(false));
    expect(fx.timelineVars).toHaveLength(0);
  });
});

describe("RedactedWord", () => {
  it("covers the word once when its heading scrolls into view", () => {
    render(<h2>Leave the <RedactedWord>address</RedactedWord> out</h2>);
    expect(fx.fromTo).toHaveBeenCalledWith(expect.any(HTMLElement), { scaleX: 0 }, expect.objectContaining({ scaleX: 1, scrollTrigger: expect.objectContaining({ once: true }) }));
    expect(screen.getByRole("heading")).toHaveTextContent("Leave the address out");
  });

  it("shows the bar at rest under reduced motion", () => {
    reducedMotion(true);
    render(<RedactedWord>address</RedactedWord>);
    expect(fx.set).toHaveBeenCalledWith(expect.any(HTMLElement), { scaleX: 1 });
    expect(fx.fromTo).not.toHaveBeenCalled();
  });
});

describe("Hero frame and facts", () => {
  it("renders a decorative frame and four labelled facts", () => {
    const { container } = render(<><HeroFrame /><HeroFacts /></>);
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(screen.getAllByRole("term")).toHaveLength(4);
    expect(screen.getByText("wallet addresses in the host's login result")).toBeInTheDocument();
  });
});
