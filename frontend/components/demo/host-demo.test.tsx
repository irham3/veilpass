// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publicAppLinks } from "@/lib/public-app-links";

import { HostDemo } from "./host-demo";

const { login } = vi.hoisted(() => ({ login: vi.fn() }));
vi.mock("@veilpass/sdk", () => ({
  VeilPass: class { login = login; },
  VeilPassError: class extends Error { constructor(readonly code: string) { super(code); } },
}));

const signedOut = () => new Response(JSON.stringify({ authenticated: false }), { status: 401 });
const session = (privateAppId: string) => new Response(JSON.stringify({ authenticated: true, privateAppId }), { status: 200 });
const loginButton = () => screen.findByRole("button", { name: "Log in with VeilPass" });

beforeEach(() => {
  login.mockReset();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("demo host app", () => {
  it("renders on the server without the carried ID, which only the browser can see", () => {
    window.location.hash = "other-id=vp_app_a_id";
    expect(renderToString(<HostDemo app="app-b" />)).not.toContain("vp_app_a_id");
  });

  it("shows what an existing session holds and the next step, without offering login again", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(session("vp_app_a_1")));
    render(<HostDemo app="app-a" />);

    expect(await screen.findByTestId("private-id")).toHaveTextContent("vp_app_a_1");
    expect(screen.getByText("Not received")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Log in with VeilPass" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next: log in to App B" })).toHaveAttribute("href", `${publicAppLinks.appB}/#other-id=vp_app_a_1`);
  });

  it("compares the ID carried from the other app and ignores a malformed one", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => session("vp_app_b_1")));
    window.location.hash = "#other-id=vp_app_a_1";
    render(<HostDemo app="app-b" />);
    expect(await screen.findByTestId("other-id")).toHaveTextContent("vp_app_a_1");
    cleanup();

    window.location.hash = "#other-id=call%20this%20number";
    render(<HostDemo app="app-b" />);
    await screen.findByTestId("private-id");
    expect(screen.queryByTestId("other-id")).not.toBeInTheDocument();
  });

  it("signs in once for a double click and waits for the session check first", async () => {
    let finishSession!: (response: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { finishSession = resolve; })));
    let finishLogin!: (value: { privateAppId: string }) => void;
    login.mockImplementation(() => new Promise((resolve) => { finishLogin = resolve; }));
    render(<HostDemo app="app-a" />);
    expect(await loginButton()).toBeDisabled();
    await act(async () => finishSession(signedOut()));

    const button = await loginButton();
    act(() => { fireEvent.click(button); fireEvent.click(button); });
    expect(login).toHaveBeenCalledOnce();
    expect(screen.getByRole("status")).toHaveTextContent("Finish in the VeilPass window");
    act(() => login.mock.calls[0][0].onVerifying());
    expect(screen.getByRole("status")).toHaveTextContent("App A is checking your proof");
    await act(async () => finishLogin({ privateAppId: "vp_new_login" }));
    expect(screen.getByTestId("private-id")).toHaveTextContent("vp_new_login");
  });

  it("still offers login when the session check cannot reach the server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<HostDemo app="app-a" />);
    await waitFor(async () => expect(await loginButton()).toBeEnabled());
  });

  it("explains a failed login in words and lets the visitor retry", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(signedOut()));
    login.mockRejectedValueOnce(new (await import("@veilpass/sdk")).VeilPassError("POPUP_CLOSED", "closed"));
    render(<HostDemo app="app-a" />);
    await waitFor(async () => expect(await loginButton()).toBeEnabled());
    fireEvent.click(await loginButton());
    expect(await screen.findByRole("alert")).toHaveTextContent("The login window was closed before login finished");

    login.mockRejectedValueOnce("unexpected");
    fireEvent.click(await loginButton());
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("The login service is not responding"));
  });

  it("signs out only after the server confirms it", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(session("vp_app_a_1"))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<HostDemo app="app-a" />);
    const signOut = await screen.findByRole("button", { name: "Sign out" });
    fireEvent.click(signOut);
    expect(await screen.findByRole("alert")).toHaveTextContent("You are still signed in");
    fireEvent.click(signOut);
    expect(await loginButton()).toBeEnabled();
    expect(fetchMock).toHaveBeenLastCalledWith("/api/session", { method: "DELETE", credentials: "same-origin" });
  });
});
