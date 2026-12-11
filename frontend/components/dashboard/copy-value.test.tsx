// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CopyValue } from "./copy-value";

describe("CopyValue", () => {
  afterEach(cleanup);

  it("announces success, resets on blur, and reports a blocked clipboard", async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("blocked"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    render(<CopyValue label="Gate owner" value="GOWNER" />);
    const button = screen.getByRole("button", { name: "Copy Gate owner" });
    fireEvent.click(button);
    expect(await screen.findByText("Gate owner copied")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("GOWNER");
    fireEvent.blur(button);
    expect(screen.queryByText("Gate owner copied")).not.toBeInTheDocument();
    fireEvent.click(button);
    expect(await screen.findByText("Copy failed")).toBeInTheDocument();
  });
});
