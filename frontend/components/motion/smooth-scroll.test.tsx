// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const lenis = vi.hoisted(() => ({ raf: vi.fn(), on: vi.fn(), destroy: vi.fn(), created: vi.fn() }));
vi.mock("lenis", () => ({ default: class { constructor(options: unknown) { lenis.created(options); } raf = lenis.raf; on = lenis.on; destroy = lenis.destroy; } }));
const ticker = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn(), lagSmoothing: vi.fn() }));
vi.mock("gsap", () => ({ default: { registerPlugin: vi.fn(), ticker } }));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: { update: vi.fn() } }));

import { SmoothScroll } from "./smooth-scroll";

afterEach(() => { vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe("SmoothScroll", () => {
  it("drives Lenis from the GSAP ticker and cleans up", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    const { unmount } = render(<SmoothScroll />);
    expect(lenis.created).toHaveBeenCalledWith({ autoRaf: false, anchors: true });
    const tick = ticker.add.mock.calls[0][0] as (time: number) => void;
    tick(2);
    expect(lenis.raf).toHaveBeenCalledWith(2000);
    unmount();
    expect(ticker.remove).toHaveBeenCalledWith(tick);
    expect(lenis.destroy).toHaveBeenCalled();
  });

  it("keeps native scrolling when motion is reduced", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<SmoothScroll />);
    expect(lenis.created).not.toHaveBeenCalled();
  });
});
