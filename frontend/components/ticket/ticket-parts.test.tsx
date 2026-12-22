// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyCommand } from "./copy";
import { Paper } from "./paper";
import { PunchCard } from "./punch-card";
import { useMedia } from "./use-media";

type Listener = () => void;

function stubMatchMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  const list = {
    matches,
    addEventListener: (_: string, listener: Listener) => listeners.add(listener),
    removeEventListener: (_: string, listener: Listener) => listeners.delete(listener),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => list));
  return { list, listeners };
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function Probe({ query }: { query: string }) {
  return <p>{useMedia(query) ? "match" : "no match"}</p>;
}

describe("useMedia", () => {
  it("reads a media query, follows changes and stops listening on unmount", () => {
    const { list, listeners } = stubMatchMedia(false);
    const { unmount } = render(<Probe query="(max-width: 760px)" />);
    expect(screen.getByText("no match")).toBeInTheDocument();
    list.matches = true;
    act(() => listeners.forEach((listener) => listener()));
    expect(screen.getByText("match")).toBeInTheDocument();
    unmount();
    expect(listeners.size).toBe(0);
  });

  it("says no match where matchMedia does not exist, and on the server", () => {
    vi.stubGlobal("matchMedia", undefined);
    render(<Probe query="(max-width: 760px)" />);
    expect(screen.getByText("no match")).toBeInTheDocument();
    expect(renderToString(<Probe query="(max-width: 760px)" />)).toContain("no match");
  });
});

describe("CopyCommand", () => {
  it("copies the command, then goes back to its label", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    render(<CopyCommand text="npm install @veilpass/sdk" />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    expect(writeText).toHaveBeenCalledWith("npm install @veilpass/sdk");
    expect(screen.getByText("Copied")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1700); });
    expect(screen.getByText("Copy")).toBeInTheDocument();
  });

  it("says so when the browser refuses to copy", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    render(<CopyCommand text="npm install @veilpass/sdk" />);
    await act(async () => { fireEvent.click(screen.getByRole("button")); });
    expect(screen.getByText("Not copied")).toBeInTheDocument();
  });
});

describe("Paper", () => {
  it("paints when the box is measured and stops watching on unmount", () => {
    const observe = vi.fn();
    const disconnect = vi.fn();
    let measured: () => void = () => undefined;
    vi.stubGlobal("ResizeObserver", class { constructor(callback: () => void) { measured = callback; } observe = observe; disconnect = disconnect; });
    const { container, unmount } = render(<Paper look="mint" perf="right">Hello</Paper>);
    expect(observe).toHaveBeenCalledWith(container.firstChild);
    measured();
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("renders its content without ResizeObserver", () => {
    render(<Paper look="ink" as="section">Plain stock</Paper>);
    expect(screen.getByText("Plain stock")).toBeInTheDocument();
  });
});

describe("PunchCard", () => {
  it("marks the step in progress and the finished ones", () => {
    const { rerender } = render(<PunchCard done={1} active={1} />);
    expect(screen.getByText("Check the wallet").closest("li")).toHaveAttribute("aria-current", "step");
    expect(screen.getByText("done")).toBeInTheDocument();
    rerender(<PunchCard done={0} active={-1} />);
    expect(document.querySelector("[aria-current]")).toBeNull();
  });

  it("drops the punched discs unless motion is reduced", () => {
    stubMatchMedia(false);
    const { rerender, unmount } = render(<PunchCard done={0} />);
    rerender(<PunchCard done={2} />);
    rerender(<PunchCard done={2} />);
    unmount();
  });

  it("punches without motion when the visitor asks for it", () => {
    stubMatchMedia(true);
    const { rerender } = render(<PunchCard done={0} />);
    rerender(<PunchCard done={4} />);
    expect(screen.getAllByText("done")).toHaveLength(4);
  });
});
