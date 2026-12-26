// @vitest-environment jsdom
import { createEvent, fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { DocsSearch } from "./docs-search";

const field = () => screen.queryByPlaceholderText("A word or an error code");
const openSearch = () => {
  render(<DocsSearch />);
  fireEvent.click(screen.getByRole("button", { name: "Search docs" }));
};
/** jsdom has no layout, so the dialog gets a fixed box from 100 to 300. */
const clickAt = (target: Element, clientX: number, clientY: number) => fireEvent(target, createEvent.click(target, { clientX, clientY }));

describe("docs search dialog", () => {
  beforeAll(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Element.prototype.scrollIntoView = vi.fn();
    HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
    HTMLDialogElement.prototype.close = function close() { this.open = false; this.dispatchEvent(new Event("close")); };
    HTMLDialogElement.prototype.getBoundingClientRect = () => new DOMRect(100, 100, 200, 200);
  });
  beforeEach(() => push.mockClear());

  it("opens a found section and closes", () => {
    openSearch();
    fireEvent.change(field()!, { target: { value: "Gate on XLM" } });
    fireEvent.click(screen.getByRole("option", { name: /Gate on XLM/ }));
    expect(push).toHaveBeenCalledWith("/docs/networks#gate-on-xlm");
    expect(field()).toBeNull();
  });

  it("says so when nothing matches", () => {
    openSearch();
    fireEvent.change(field()!, { target: { value: "zebra" } });
    expect(screen.getByText(/^Nothing found/)).toBeInTheDocument();
  });

  it("opens with Ctrl or Cmd and K only, and keeps the query when pressed again", () => {
    render(<DocsSearch />);
    fireEvent.keyDown(window, { key: "k" });
    fireEvent.keyDown(window, { key: "j", ctrlKey: true });
    expect(field()).toBeNull();
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    fireEvent.change(field()!, { target: { value: "epoch" } });
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(field()).toHaveValue("epoch");
  });

  it("closes from the button and the backdrop, not from a click inside", () => {
    openSearch();
    const dialog = screen.getByRole("dialog");
    clickAt(field()!, 0, 0);
    clickAt(dialog, 200, 200);
    expect(field()).not.toBeNull();
    for (const [x, y] of [[50, 200], [350, 200], [200, 50], [200, 350]] as const) {
      clickAt(dialog, x, y);
      expect(field()).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Search docs" }));
    }
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(field()).toBeNull();
  });
});
