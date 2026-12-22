// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DemoBench } from "./demo-bench";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("DemoBench", () => {
  it("names the refusal for a revoked credential", () => {
    render(<DemoBench />);
    fireEvent.click(screen.getByRole("button", { name: "Revoke credential" }));
    fireEvent.click(screen.getByRole("button", { name: "Log in with VeilPass" }));
    expect(screen.getByTestId("demo-payload")).toHaveTextContent("Refused. The credential was revoked.");
    expect(within(screen.getByRole("list", { name: "Verification log entries" })).getByText("Refused")).toBeInTheDocument();
  });

  it("compares the standard payload, successful scoped logins, replay, and revocation", async () => {
    render(<DemoBench />);

    expect(screen.getByTestId("demo-payload")).toHaveTextContent("has received nothing yet");
    expect(screen.getByRole("button", { name: "Replay last login" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /Standard wallet login/ }));
    expect(screen.getByTestId("demo-payload")).toHaveTextContent("received the wallet address GBRP");

    fireEvent.click(screen.getByRole("button", { name: "Log in with VeilPass" }));
    expect(screen.getByText("Login at App A")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("Pass")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Replay last login" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Replay last login" }));
    expect(screen.getByText("Replayed login")).toBeInTheDocument();
    expect(screen.getByText("Refused")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Revoke credential" }));
    expect(screen.getByRole("button", { name: "Credential revoked" })).toBeDisabled();
  }, 15_000);

  it("isolates App B results and reset clears the event history and simulation state", async () => {
    render(<DemoBench />);
    const appBTab = screen.getByRole("tab", { name: /App B/ });
    fireEvent.mouseDown(appBTab, { button: 0, ctrlKey: false });
    await waitFor(() => expect(appBTab).toHaveAttribute("aria-selected", "true"));
    fireEvent.click(screen.getByRole("button", { name: "Log in with VeilPass" }));
    expect(screen.getByText("Login at App B")).toBeInTheDocument();

    const log = screen.getByRole("list", { name: "Verification log entries" });
    expect(within(log).getByText("Pass")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Revoke credential" }));
    fireEvent.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByRole("button", { name: "Revoke credential" })).toBeEnabled();
    expect(screen.getByText("Logins, replays and refusals are listed here.")).toBeInTheDocument();
    expect(screen.queryByText("Login at App B")).not.toBeInTheDocument();
  });

});
