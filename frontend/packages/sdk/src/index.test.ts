// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import { VeilPass, VeilPassError } from "./index";

const challenge = {
  challengeId: "challenge-1",
  challenge: "opaque-challenge",
  origin: "https://app.example",
  gateId: "premium-holder",
  expiresAt: "2030-01-01T00:00:00.000Z",
};

const proof = {
  challengeId: "challenge-1",
  proof: "proof-payload",
  publicInputs: {
    gateId: "premium-holder",
    epoch: 1,
    origin: "https://app.example",
    challengeHash: "hash",
    credentialRoot: "root",
    privateAppId: "vp_private",
    loginNullifier: "nullifier",
    proofCreatedAt: "2029-12-31T23:59:00.000Z",
    proofExpiresAt: "2030-01-01T00:00:00.000Z",
  },
};

const verified = {
  ok: true,
  eligible: true,
  privateAppId: "vp_private",
  gateId: "premium-holder",
  epoch: 1,
  origin: "https://app.example",
  expiresAt: "2030-01-01T00:00:00.000Z",
};

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("VeilPass browser login", () => {
  it("rejects unusable options before opening a window", async () => {
    const open = vi.spyOn(window, "open");
    expect(() => new VeilPass({ loginOrigin: "not a url" })).toThrow(expect.objectContaining({ code: "INVALID_OPTIONS" }));
    const client = new VeilPass({ loginOrigin: "https://login.example" });
    for (const timeoutMs of [1.5, 0, 2_147_483_648]) {
      await expect(client.login({ gateId: "premium-holder", timeoutMs })).rejects.toMatchObject({ code: "INVALID_OPTIONS" });
    }
    expect(open).not.toHaveBeenCalled();
  });

  it("reports a blocked popup without making a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "open").mockReturnValue(null);

    const client = new VeilPass({ loginOrigin: "https://login.example" });

    await expect(client.login({ gateId: "premium-holder" })).rejects.toMatchObject({ code: "POPUP_BLOCKED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a challenge only after the trusted popup is ready, then verifies the proof", async () => {
    const popup = {
      postMessage: vi.fn(),
      close: vi.fn(),
    } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => {
      openedUrl = String(url);
      return popup;
    });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(verified), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const client = new VeilPass({ loginOrigin: "https://login.example" });
    const resultPromise = client.login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(openedUrl).searchParams.get("state");
    expect(state).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();

    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://login.example",
      source: popup,
      data: { type: "veilpass:ready", state },
    }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalledWith(
      { type: "veilpass:challenge", state, challenge },
      "https://login.example",
    ));

    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://login.example",
      source: popup,
      data: { type: "veilpass:ready", state },
    }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalledTimes(2));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://login.example",
      source: popup,
      data: { type: "veilpass:proof", state, payload: proof },
    }));

    await expect(resultPromise).resolves.toEqual(verified);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/challenges", expect.objectContaining({ method: "POST" }));
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/verify", expect.objectContaining({ method: "POST" }));
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it("keeps the window open through enrollment and then issues a fresh challenge", async () => {
    vi.useFakeTimers();
    const popup = { postMessage: vi.fn(), close: vi.fn(), closed: false } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ...challenge, challengeId: "challenge-2" }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder" }).catch((error: unknown) => error);
    const state = new URL(openedUrl).searchParams.get("state");
    const announceReady = () => window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    announceReady();
    await vi.advanceTimersByTimeAsync(6 * 60_000);
    expect(popup.close).not.toHaveBeenCalled();

    announceReady();
    await vi.advanceTimersByTimeAsync(0);
    expect(popup.postMessage).toHaveBeenLastCalledWith(
      { type: "veilpass:challenge", state, challenge: { ...challenge, challengeId: "challenge-2" } },
      "https://login.example",
    );

    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(await result).toMatchObject({ code: "TIMEOUT" });
  });

  it("normalizes public errors into a typed VeilPassError", () => {
    const error = new VeilPassError("PROOF_INVALID", "Invalid proof");
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe("VeilPassError");
    expect(error.code).toBe("PROOF_INVALID");
  });

  it("submits a trusted proof only once when the popup repeats its message", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    let resolveVerification!: (response: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveVerification = resolve; }));
    vi.stubGlobal("fetch", fetchMock);

    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder" });
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalled());
    const proofMessage = { type: "veilpass:proof", state, payload: proof };
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: proofMessage }));
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: proofMessage }));

    expect(fetchMock).toHaveBeenCalledTimes(2);
    resolveVerification(new Response(JSON.stringify(verified), { status: 200 }));
    await expect(promise).resolves.toEqual(verified);
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it("surfaces challenge creation failures from the trusted login popup", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("challenge service down")));
    const client = new VeilPass({ loginOrigin: "https://login.example" });
    const promise = client.login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://evil.example", source: popup, data: { type: "veilpass:proof", state, payload: proof } }));
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await expect(promise).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "challenge service down" });
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it("rejects verification failures and times out abandoned popups", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(popup);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: false, error: "PROOF_INVALID", requestId: "req-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new VeilPass({ loginOrigin: "https://login.example" });
    const promise = client.login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(String((window.open as unknown as { mock: { calls: unknown[][] } }).mock.calls[0][0])).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalled());
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:proof", state, payload: proof } }));
    await expect(promise).rejects.toMatchObject({ code: "PROOF_INVALID" });

    vi.restoreAllMocks();
    const timeoutPopup = { close: vi.fn() } as unknown as Window;
    vi.spyOn(window, "open").mockReturnValue(timeoutPopup);
    const timeoutPromise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 1 });
    await expect(timeoutPromise).rejects.toMatchObject({ code: "TIMEOUT" });
    expect(timeoutPopup.close).toHaveBeenCalledOnce();
  });

  it("rejects a popup closed while its challenge request is still resolving", async () => {
    vi.useFakeTimers();
    const popup = { postMessage: vi.fn(), close: vi.fn(), closed: false } as unknown as Window;
    let openedUrl = "";
    let resolveChallenge!: (response: Response) => void;
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>((resolve) => { resolveChallenge = resolve; })));

    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const result = promise.then((value) => value, (error: unknown) => error);
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await Promise.resolve();

    await vi.advanceTimersByTimeAsync(400);
    (popup as unknown as { closed: boolean }).closed = true;
    resolveChallenge(new Response(JSON.stringify(challenge), { status: 201 }));
    await Promise.resolve();
    await Promise.resolve();
    expect(popup.postMessage).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(400);
    expect(await result).toMatchObject({ code: "POPUP_CLOSED" });
  });

  it("ignores a late challenge failure after the login has timed out", async () => {
    vi.useFakeTimers();
    const popup = { postMessage: vi.fn(), close: vi.fn(), closed: false } as unknown as Window;
    let openedUrl = "";
    let rejectChallenge!: (reason: unknown) => void;
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => new Promise<Response>((_, reject) => { rejectChallenge = reject; })));

    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 100 });
    const result = promise.then((value) => value, (error: unknown) => error);
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await Promise.resolve();

    await vi.advanceTimersByTimeAsync(100);
    expect(await result).toMatchObject({ code: "TIMEOUT" });
    rejectChallenge(new Error("late challenge failure"));
    await Promise.resolve();
    await Promise.resolve();
    expect(popup.close).toHaveBeenCalledOnce();
  });

  it("normalizes transport failures while verifying a proof", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockRejectedValueOnce(new Error("verify service down"));
    vi.stubGlobal("fetch", fetchMock);
    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalled());
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:proof", state, payload: proof } }));
    await expect(promise).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "verify service down" });
  });

  it("uses generic messages for non-Error service failures", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    const fetchMock = vi.fn().mockRejectedValue("offline");
    vi.stubGlobal("fetch", fetchMock);
    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await expect(promise).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "Could not create a login challenge" });
  });

  it("uses the generic verification message for non-Error failures", async () => {
    const popup = { postMessage: vi.fn(), close: vi.fn() } as unknown as Window;
    let openedUrl = "";
    vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockRejectedValueOnce("offline"));
    const promise = new VeilPass({ loginOrigin: "https://login.example" }).login({ gateId: "premium-holder", timeoutMs: 5_000 });
    const state = new URL(openedUrl).searchParams.get("state");
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:ready", state } }));
    await vi.waitFor(() => expect(popup.postMessage).toHaveBeenCalled());
    window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data: { type: "veilpass:proof", state, payload: proof } }));
    await expect(promise).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: "Verification unavailable" });
  });
});

function startLogin(fetchMock: ReturnType<typeof vi.fn>, timeoutMs = 5_000, onVerifying?: () => void) {
  const popup = { postMessage: vi.fn(), close: vi.fn(), closed: false } as unknown as Window;
  let openedUrl = "";
  vi.spyOn(window, "open").mockImplementation((url) => { openedUrl = String(url); return popup; });
  vi.stubGlobal("fetch", fetchMock);
  const client = new VeilPass({ loginOrigin: "https://login.example" });
  const promise = client.login({ gateId: "premium-holder", timeoutMs, onVerifying });
  const outcome = promise.then((value) => value, (error: unknown) => error);
  const state = new URL(openedUrl).searchParams.get("state");
  const send = (data: unknown) => window.dispatchEvent(new MessageEvent("message", { origin: "https://login.example", source: popup, data }));
  return { client, popup, outcome, ready: () => send({ type: "veilpass:ready", state }), sendProof: () => send({ type: "veilpass:proof", state, payload: proof }) };
}

describe("VeilPass login failure handling", () => {
  it("lets the verify response decide the outcome when the popup closes during verification", async () => {
    vi.useFakeTimers();
    let resolveVerification!: (response: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveVerification = resolve; }));
    const login = startLogin(fetchMock);
    login.ready();
    await vi.advanceTimersByTimeAsync(0);
    login.sendProof();
    (login.popup as unknown as { closed: boolean }).closed = true;
    await vi.advanceTimersByTimeAsync(6_000);
    resolveVerification(new Response(JSON.stringify(verified), { status: 200 }));
    await vi.advanceTimersByTimeAsync(0);
    expect(await login.outcome).toEqual(verified);
  });

  it("closes the window as soon as the proof arrives and says that verification started", async () => {
    let resolveVerification!: (response: Response) => void;
    const onVerifying = vi.fn();
    const login = startLogin(vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { resolveVerification = resolve; })), 5_000, onVerifying);
    login.ready();
    await vi.waitFor(() => expect(login.popup.postMessage).toHaveBeenCalled());
    expect(onVerifying).not.toHaveBeenCalled();
    login.sendProof();
    expect(login.popup.close).toHaveBeenCalledOnce();
    expect(onVerifying).toHaveBeenCalledOnce();
    resolveVerification(new Response(JSON.stringify(verified), { status: 200 }));
    expect(await login.outcome).toEqual(verified);
  });

  it("centers the login window over the page that opens it", async () => {
    vi.stubGlobal("screenX", -1400);
    vi.stubGlobal("screenY", 40);
    vi.stubGlobal("outerWidth", 1320);
    vi.stubGlobal("outerHeight", 900);
    startLogin(vi.fn());
    expect(window.open).toHaveBeenCalledWith(expect.any(URL), "veilpass-login", "popup,width=520,height=720,left=-1000,top=130");
  });

  it("keeps the documented error code when /api/challenges rejects the request", async () => {
    const body = { ok: false, error: "RATE_LIMITED", requestId: "req-1" };
    const login = startLogin(vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 429 })));
    login.ready();
    expect(await login.outcome).toMatchObject({ code: "RATE_LIMITED" });
    expect(login.popup.close).toHaveBeenCalledOnce();
  });

  it("reports an unreadable non-OK verify reply as SERVICE_UNAVAILABLE with the HTTP status and cause", async () => {
    const login = startLogin(vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response("<html>Bad gateway</html>", { status: 502 })));
    login.ready();
    await vi.waitFor(() => expect(login.popup.postMessage).toHaveBeenCalled());
    login.sendProof();
    const error = await login.outcome;
    expect(error).toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("HTTP 502") });
    expect((error as VeilPassError).cause).toBeDefined();
  });

  it("reports a non-OK verify reply with an undocumented JSON body as SERVICE_UNAVAILABLE", async () => {
    const login = startLogin(vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ message: "Internal error" }), { status: 500 })));
    login.ready();
    await vi.waitFor(() => expect(login.popup.postMessage).toHaveBeenCalled());
    login.sendProof();
    const error = await login.outcome;
    expect(error).toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("HTTP 500") });
    expect((error as VeilPassError).cause).toEqual({ message: "Internal error" });
  });

  it("reports an OK verify reply that is not a verified login as SERVICE_UNAVAILABLE", async () => {
    const login = startLogin(vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(challenge), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 })));
    login.ready();
    await vi.waitFor(() => expect(login.popup.postMessage).toHaveBeenCalled());
    login.sendProof();
    await expect(login.outcome).resolves.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("HTTP 200") });
  });

  it("refuses a second login while one is open and allows another once it ends", async () => {
    vi.useFakeTimers();
    const login = startLogin(vi.fn());
    await expect(login.client.login({ gateId: "premium-holder" })).rejects.toMatchObject({ code: "LOGIN_IN_PROGRESS" });
    expect(window.open).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await login.outcome).toMatchObject({ code: "TIMEOUT" });
    void login.client.login({ gateId: "premium-holder" }).catch(() => undefined);
    expect(window.open).toHaveBeenCalledTimes(2);
  });
});
