// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useActiveSection } from "./use-active-section";

function addSection(id: string, top: number) {
  const element = document.createElement("section");
  element.id = id;
  element.getBoundingClientRect = () => ({ top }) as DOMRect;
  document.body.append(element);
  return element;
}

describe("useActiveSection", () => {
  afterEach(() => { document.body.innerHTML = ""; Object.defineProperty(window, "scrollY", { value: 0, configurable: true }); });

  it("follows the last heading above the reading line, then the last one at the bottom", async () => {
    const first = addSection("first", 400);
    addSection("second", 900);
    const { result } = renderHook(() => useActiveSection(["first", "second", "not-rendered"]));
    await waitFor(() => expect(result.current).toBe("first"));

    first.getBoundingClientRect = () => ({ top: 20 }) as DOMRect;
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(result.current).toBe("first");

    Object.defineProperty(window, "scrollY", { value: 5_000, configurable: true });
    act(() => { window.dispatchEvent(new Event("scroll")); });
    expect(result.current).toBe("not-rendered");
  });

  it("reports nothing for a page without sections", () => {
    const { result } = renderHook(() => useActiveSection([]));
    act(() => { window.dispatchEvent(new Event("resize")); });
    expect(result.current).toBeNull();
  });
});
