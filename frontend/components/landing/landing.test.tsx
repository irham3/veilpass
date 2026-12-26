// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const motion = vi.hoisted(() => {
  const chain = { from: vi.fn(), fromTo: vi.fn(), to: vi.fn(), set: vi.fn(), call: vi.fn(), kill: vi.fn() };
  for (const step of Object.values(chain)) step.mockReturnValue(chain);
  // The punching timeline runs at once, so the finished card can be read.
  chain.call.mockImplementation((run: (value: number) => void, [value]: [number]) => { run(value); return chain; });
  return { chain, timeline: vi.fn(() => chain), from: vi.fn(), fromTo: vi.fn() };
});
vi.mock("gsap", () => ({
  default: {
    registerPlugin: vi.fn(), timeline: motion.timeline, from: motion.from, fromTo: motion.fromTo, killTweensOf: vi.fn(),
    to: () => ({ kill: vi.fn() }), set: vi.fn(),
    utils: { toArray: (selector: string) => [...document.querySelectorAll(selector)] },
  },
}));
vi.mock("gsap/ScrollTrigger", () => ({ ScrollTrigger: {} }));
vi.mock("@gsap/react", () => ({ useGSAP: (run: () => void) => { const once = useRef(run); useEffect(() => { once.current(); }, []); } }));
vi.mock("next/link", () => ({ default: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) => <a href={href} {...props}>{children}</a> }));

const pile = vi.hoisted(() => ({ create: vi.fn(), ready: vi.fn() }));
vi.mock("@/components/ticket/pile", () => ({ createPile: pile.create }));
vi.mock("@/components/ticket/print", async (original) => ({ ...(await original<typeof import("@/components/ticket/print")>()), printFontsReady: pile.ready }));

const demo = vi.hoisted((): { testnetDemoPath: string | null } => ({ testnetDemoPath: null }));
vi.mock("@/lib/demo/networks", () => ({ get testnetDemoPath() { return demo.testnetDemoPath; } }));

import { Apps } from "./apps";
import { Build } from "./build";
import { Close } from "./close";
import { Enroll } from "./enroll";
import { Hero } from "./hero";
import { Sight } from "./sight";

function stubMedia({ small = false, reduced = false }) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? reduced : small,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeEach(() => {
  pile.ready.mockResolvedValue(undefined);
  stubMedia({});
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("Hero", () => {
  it("offers Mainnet only when this deployment has one", () => {
    pile.create.mockReturnValue({ dispose: vi.fn() });
    const { unmount } = render(<Hero />);
    expect(screen.queryByRole("link", { name: "Free on Testnet" })).toBeNull();
    unmount();
    demo.testnetDemoPath = "/demo?network=testnet";
    render(<Hero />);
    expect(screen.getByRole("link", { name: "Free on Testnet" })).toHaveAttribute("href", "/demo?network=testnet");
    demo.testnetDemoPath = null;
  });

  it("keeps the flat ticket working when WebGL is missing", async () => {
    pile.create.mockImplementation(() => { throw new Error("no WebGL"); });
    render(<Hero />);
    await waitFor(() => expect(pile.create).toHaveBeenCalled());
    expect(screen.getByTestId("hero-gets")).toHaveTextContent("would see GBRP");
    fireEvent.click(screen.getByRole("button", { name: "App B" }));
    expect(screen.getByRole("button", { name: "App B" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Your app" }));
    expect(screen.getByTestId("hero-gets")).toHaveTextContent("your app would see");
    fireEvent.click(screen.getByRole("button", { name: "Tear off the wallet" }));
    expect(screen.getByTestId("hero-gets")).toHaveTextContent("and no address");
    fireEvent.click(screen.getByRole("button", { name: "Put it back" }));
    expect(screen.getByTestId("hero-gets")).toHaveTextContent("would see");
  });

  it("hands the buttons to the 3D pile and releases it on unmount", async () => {
    const live = { rip: vi.fn(), choose: vi.fn(), dispose: vi.fn() };
    pile.create.mockReturnValue(live);
    const { unmount } = render(<Hero />);
    await waitFor(() => expect(pile.create).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "App B" }));
    fireEvent.click(screen.getByRole("button", { name: "Tear off the wallet" }));
    expect(live.choose).toHaveBeenCalledWith("b");
    expect(live.rip).toHaveBeenCalled();
    unmount();
    expect(live.dispose).toHaveBeenCalled();
  });

  it("throws the pile away when it is ready only after the page is gone", async () => {
    const live = { rip: vi.fn(), choose: vi.fn(), dispose: vi.fn() };
    let finish: (value: typeof live) => void = () => undefined;
    pile.create.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { unmount } = render(<Hero />);
    await waitFor(() => expect(pile.create).toHaveBeenCalled());
    unmount();
    finish(live);
    await waitFor(() => expect(live.dispose).toHaveBeenCalled());
  });

  it("does not start the pile after it was removed", async () => {
    pile.create.mockReturnValue({ rip: vi.fn(), choose: vi.fn(), dispose: vi.fn() });
    render(<Hero />).unmount();
    await act(async () => { await Promise.resolve(); });
    expect(pile.create).not.toHaveBeenCalled();
  });
});

describe.each([
  { small: false, reduced: false },
  { small: true, reduced: true },
  { small: true, reduced: false },
])("scroll sections (%o)", (media) => {
  beforeEach(() => stubMedia(media));

  it("prints the same ID when someone logs in to an app again", () => {
    render(<Apps />);
    fireEvent.click(screen.getByRole("button", { name: "Log in to App A" }));
    expect(screen.getByText("Visit 2, same ID")).toBeInTheDocument();
    expect(screen.getByText("vp_appA_72f1")).toBeInTheDocument();
    expect(screen.getAllByText("First visit")).toHaveLength(1);
  });

  it("show the apps, the enrollment card, who sees what, the build and the close", () => {
    render(<><Apps /><Enroll /><Sight /><Build /><Close /></>);
    expect(screen.getByRole("heading", { name: "One wallet check, a different ticket for every app" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Two prompts, once per browser" })).toBeInTheDocument();
    expect(screen.getAllByText("Sees it").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Does not see it").length).toBeGreaterThan(0);
    expect(screen.getByTestId("success-response")).toHaveTextContent("not in the response");
    expect(screen.getByRole("heading", { name: "Questions reviewers ask first" })).toBeInTheDocument();
    expect(screen.getAllByText("done")).toHaveLength(4);
  });

  it(media.reduced ? "starts no scroll animation" : "starts the scroll animations", () => {
    render(<><Apps /><Sight /><Build /><Close /></>);
    const started = motion.timeline.mock.calls.length + motion.from.mock.calls.length + motion.fromTo.mock.calls.length;
    expect(started > 0).toBe(!media.reduced);
  });
});
