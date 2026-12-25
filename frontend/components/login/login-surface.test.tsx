// @vitest-environment jsdom

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, loadCredential, saveCredential, proveMembership, warmProver, challengeParse, proofParse } = vi.hoisted(() => ({
  push: vi.fn(), loadCredential: vi.fn(), saveCredential: vi.fn(), proveMembership: vi.fn(), warmProver: vi.fn(),
  challengeParse: vi.fn((data: unknown) => ({ success: true, data })), proofParse: vi.fn((data: unknown) => ({ success: true, data })),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/packages/credential/src/store", () => ({ loadCredential, saveCredential }));
vi.mock("@/packages/proof/src/noir", () => ({ proveMembership, warmProver }));
vi.mock("@/packages/shared/src/contracts", () => ({
  challengeResponseSchema: { safeParse: challengeParse },
  proofResultSchema: { safeParse: proofParse },
}));

import { LoginSurface, witnessFailureMessage } from "./login-surface";

beforeEach(() => {
  push.mockReset(); loadCredential.mockReset(); saveCredential.mockReset(); proveMembership.mockReset();
  challengeParse.mockReset().mockImplementation((data) => ({ success: true, data }));
  proofParse.mockReset().mockImplementation((data) => ({ success: true, data }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  Object.defineProperty(window, "opener", { configurable: true, value: null });
});

const storedCredential = {
  gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64), credentialSalt: "2".repeat(64),
  credentialRoot: "3".repeat(64), leafIndex: 0, leafNonce: "4".repeat(64), merklePath: Array(16).fill("5".repeat(64)),
  pathIsRight: Array(16).fill(false), revocationHash: "6".repeat(64), expiresAt: "2030-01-01T00:00:00.000Z",
  issuerPublicKey: "GISSUER", issuerSignature: "signature", subjectSecret: "private", storedAt: "2026-09-29T00:00:00.000Z",
};
const witnessA = { credentialRoot: "7".repeat(64), leafIndex: 1, leafNonce: "8".repeat(64), merklePath: Array(16).fill("9".repeat(64)), pathIsRight: Array(16).fill(true), revocationHash: "a".repeat(64) };
const witnessB = { ...witnessA, credentialRoot: "b".repeat(64), leafIndex: 2 };
const resultA = { challengeId: "challenge-1", proof: "proof-a", publicInputs: { gateId: "premium-holder", credentialRoot: witnessA.credentialRoot } };
const resultB = { challengeId: "challenge-1", proof: "proof-b", publicInputs: { gateId: "premium-holder", credentialRoot: witnessB.credentialRoot } };

/** Opens the popup with a stored credential, answers each witness request and proof in turn, and clicks Continue. A body with `error` answers as a failed request. */
async function startProof(witnessAnswers: object[], proofs: object[]) {
  const opener = { postMessage: vi.fn() };
  Object.defineProperty(window, "opener", { configurable: true, value: opener });
  loadCredential.mockResolvedValue(storedCredential);
  const fetchMock = vi.fn();
  for (const body of witnessAnswers) fetchMock.mockResolvedValueOnce({ ok: !("error" in body), json: async () => body });
  for (const proof of proofs) proveMembership.mockResolvedValueOnce(proof);
  vi.stubGlobal("fetch", fetchMock);
  render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
  await screen.findByText(/usually takes under a minute/);
  window.dispatchEvent(new MessageEvent("message", {
    origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
    data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
  }));
  fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
  return { opener, fetchMock };
}

describe("hosted login witness recovery", () => {
  it("gives distinct recovery paths for stale or invalid local credentials and service outages", () => {
    expect(witnessFailureMessage("CREDENTIAL_REVOKED")).toContain("another browser");
    expect(witnessFailureMessage("CREDENTIAL_EXPIRED")).toContain("has expired");
    expect(witnessFailureMessage("GATE_MISMATCH")).toContain("does not serve");
    expect(witnessFailureMessage("STALE_EPOCH")).toContain("epoch changed");
    expect(witnessFailureMessage("PROOF_INVALID")).toContain("another Stellar network or issuer");
    expect(witnessFailureMessage("SERVICE_UNAVAILABLE")).toContain("operator checks the live gate configuration");
  });
});

describe("hosted login recovery action", () => {
  it("ignores messages with the wrong origin, source, type, or state", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    vi.stubGlobal("setInterval", vi.fn(() => 0));
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    const data = { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } };
    for (const event of [
      { origin: "https://evil.example", source: opener, data },
      { origin: "https://app-a.veilpass.dev", source: {} as Window, data },
      { origin: "https://app-a.veilpass.dev", source: opener, data: { ...data, type: "other" } },
      { origin: "https://app-a.veilpass.dev", source: opener, data: { ...data, state: "other" } },
    ]) {
      window.dispatchEvent(new MessageEvent("message", { ...event, source: event.source as Window }));
    }
    expect(screen.getByRole("status")).toHaveTextContent("Connecting to the app you came from");
    expect(screen.getByRole("button", { name: "Connecting" })).toBeDisabled();
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    expect(await screen.findByRole("status")).toHaveTextContent("Ready. Continue when you are.");
  });

  it("offers re-enrollment after a credential is absent from the active witness tree", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "CREDENTIAL_REVOKED" }) }));

    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    const retry = await screen.findByRole("button", { name: "Re-enroll this browser" });
    expect(screen.getByRole("status")).toHaveTextContent("enrolled again in another browser");
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    fireEvent.click(retry);
    await waitFor(() => expect(push).toHaveBeenCalledWith(expect.stringContaining("/dashboard/enroll?returnTo=")));
    vi.unstubAllGlobals();
    Object.defineProperty(window, "opener", { configurable: true, value: null });
  });

  it("refreshes, saves, proves, and sends the first proof when the root did not move", async () => {
    const { opener, fetchMock } = await startProof([witnessA], [resultA]);
    await waitFor(() => expect(opener.postMessage).toHaveBeenCalledWith({ type: "veilpass:proof", state: "state-1", payload: resultA }, "https://app-a.veilpass.dev"));
    expect(saveCredential).toHaveBeenCalledWith(expect.objectContaining({ ...storedCredential, ...witnessA }));
    expect(proveMembership).toHaveBeenCalledOnce();
    expect(proveMembership).toHaveBeenCalledWith(expect.objectContaining({ credential: expect.objectContaining(witnessA) }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("Proof sent");
    expect(warmProver).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Finishing" })).toBeDisabled();
  });

  it("proves again once when the gate root moves while proving", async () => {
    const { opener, fetchMock } = await startProof([witnessA, witnessB], [resultA, resultB]);
    await waitFor(() => expect(opener.postMessage).toHaveBeenCalledOnce());
    expect(opener.postMessage).toHaveBeenCalledWith({ type: "veilpass:proof", state: "state-1", payload: resultB }, "https://app-a.veilpass.dev");
    const bodies = fetchMock.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).credential);
    expect(bodies).toHaveLength(2);
    expect(bodies[1]).toEqual(bodies[0]);
    expect(bodies[0].credentialRoot).toBe("3".repeat(64));
    expect(proveMembership).toHaveBeenCalledTimes(2);
    expect(proveMembership.mock.calls[1][0].credential).toMatchObject({ credentialRoot: witnessB.credentialRoot });
    expect(saveCredential).toHaveBeenLastCalledWith(expect.objectContaining({ ...storedCredential, ...witnessB }));
    expect(screen.getByRole("status")).toHaveTextContent("Proof sent");
  });

  it("does not loop when the root moves again during the second proof", async () => {
    const witnessC = { ...witnessB, credentialRoot: "c".repeat(64) };
    const { opener, fetchMock } = await startProof([witnessA, witnessB, witnessC], [resultA, resultB]);
    await waitFor(() => expect(opener.postMessage).toHaveBeenCalledWith({ type: "veilpass:proof", state: "state-1", payload: resultB }, "https://app-a.veilpass.dev"));
    expect(proveMembership).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("sends nothing when the second proof has an invalid shape", async () => {
    proofParse.mockImplementationOnce((data) => ({ success: true, data })).mockReturnValueOnce({ success: false, data: null } as never);
    const { opener } = await startProof([witnessA, witnessB], [resultA, {}]);
    expect(await screen.findByRole("status")).toHaveTextContent("Local proof had an invalid response shape");
    expect(opener.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: "veilpass:proof" }), expect.anything());
  });

  it("still sends the proof, without offering re-enrollment, when the re-check fails", async () => {
    const { opener } = await startProof([witnessA, { error: "CREDENTIAL_REVOKED" }], [resultA]);
    await waitFor(() => expect(opener.postMessage).toHaveBeenCalledWith({ type: "veilpass:proof", state: "state-1", payload: resultA }, "https://app-a.veilpass.dev"));
    expect(proveMembership).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Re-enroll this browser" })).not.toBeInTheDocument();
  });

  it("offers renewal for an expired credential without asking the witness service", async () => {
    Object.defineProperty(window, "opener", { configurable: true, value: { postMessage: vi.fn() } });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64), expiresAt: "2020-01-01T00:00:00.000Z" });
    vi.stubGlobal("fetch", vi.fn());
    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);

    fireEvent.click(await screen.findByRole("button", { name: "Renew this browser" }));
    expect(screen.getByRole("status")).toHaveTextContent("This credential expired");
    expect(screen.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    expect(push).toHaveBeenCalledWith(expect.stringContaining("/dashboard/enroll?returnTo="));
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends neither the secret, the salt nor the wallet tag to the witness service", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({
      gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64), credentialSalt: "2".repeat(64),
      credentialRoot: "3".repeat(64), leafIndex: 0, leafNonce: "4".repeat(64), merklePath: Array(16).fill("5".repeat(64)),
      pathIsRight: Array(16).fill(false), revocationHash: "6".repeat(64), expiresAt: "2030-01-01T00:00:00.000Z",
      issuerPublicKey: "GISSUER", issuerSignature: "signature", subjectSecret: "private", storedAt: "2026-09-29T00:00:00.000Z", walletTag: "GAAAAA…AAAWHF",
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: "SERVICE_UNAVAILABLE" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());

    const body = String(fetchMock.mock.calls[0][1]?.body);
    for (const key of ["walletTag", "subjectSecret", "credentialSalt"]) expect(JSON.parse(body).credential).not.toHaveProperty(key);
    expect(body).not.toContain("GAAAAA…AAAWHF");
    expect(body).not.toContain("private");
  });

  it("does not start a proof twice when the continuation button is activated rapidly", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({
      gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64), credentialSalt: "2".repeat(64),
      credentialRoot: "3".repeat(64), leafIndex: 0, leafNonce: "4".repeat(64), merklePath: Array(16).fill("5".repeat(64)),
      pathIsRight: Array(16).fill(false), revocationHash: "6".repeat(64), expiresAt: "2030-01-01T00:00:00.000Z",
      issuerPublicKey: "GISSUER", issuerSignature: "signature", subjectSecret: "private", storedAt: "2026-09-29T00:00:00.000Z",
    });
    saveCredential.mockResolvedValue(undefined);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      credentialRoot: "7".repeat(64), leafIndex: 1, leafNonce: "8".repeat(64), merklePath: Array(16).fill("9".repeat(64)),
      pathIsRight: Array(16).fill(true), revocationHash: "a".repeat(64),
    }) }));
    let finishProof!: (proof: unknown) => void;
    proveMembership.mockImplementation(() => new Promise((resolve) => { finishProof = resolve; }));
    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    const continueButton = await screen.findByRole("button", { name: "Continue" });

    act(() => {
      fireEvent.click(continueButton);
      fireEvent.click(continueButton);
    });

    await waitFor(() => expect(proveMembership).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledOnce();
    await act(async () => finishProof({ challengeId: "challenge-1", proof: "proof", publicInputs: { credentialRoot: "7".repeat(64) } }));
    expect(opener.postMessage.mock.calls.filter(([message]) => message.type === "veilpass:proof")).toHaveLength(1);
  });

  it("does nothing if the opener closes after the challenge is already available", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    const continueButton = await screen.findByRole("button", { name: "Continue" });
    Object.defineProperty(window, "opener", { configurable: true, value: null });
    fireEvent.click(continueButton);

    expect(fetchMock).not.toHaveBeenCalled();
    expect(proveMembership).not.toHaveBeenCalled();
  });

  it("reports an invalid host challenge and recovers when local storage is unavailable", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    const { unmount } = render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "other-gate", origin: "https://app-a.veilpass.dev" } },
    }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Challenge binding rejected");
    unmount();

    loadCredential.mockRejectedValue(new Error("IndexedDB unavailable"));
    render(<LoginSurface gateId="premium-holder" state="state-2" hostOrigin="https://app-a.veilpass.dev" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Local credential storage is unavailable");
  });

  it("reports a lost popup connection and rejects malformed host challenge data", async () => {
    Object.defineProperty(window, "opener", { configurable: true, value: null });
    loadCredential.mockResolvedValue(null);
    const { unmount } = render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    expect(await screen.findByRole("alert")).toHaveTextContent("lost its connection to the host app");
    expect(screen.getByRole("button", { name: "Close this window and try again" })).toBeDisabled();
    unmount();

    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    challengeParse.mockReturnValueOnce({ success: false, data: null } as never);
    render(<LoginSurface gateId="premium-holder" state="state-2" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-2", challenge: null },
    }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Challenge binding rejected");
  });

  it("handles invalid witness JSON, witness shapes, and proof results safely", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, json: async () => ({ error: 7 }) });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<LoginSurface gateId="premium-holder" state="state-1" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-1", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("credential witness service is unavailable");
    unmount();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({}) });
    const second = render(<LoginSurface gateId="premium-holder" state="state-2" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-2", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("witness service returned an invalid response");
    second.unmount();

    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({
      credentialRoot: "3".repeat(64), leafIndex: 0, leafNonce: "4".repeat(64), merklePath: Array(16).fill("5".repeat(64)), pathIsRight: Array(16).fill(false), revocationHash: "6".repeat(64),
    }) });
    proofParse.mockReturnValueOnce({ success: false, data: null } as never);
    proveMembership.mockResolvedValueOnce({});
    const third = render(<LoginSurface gateId="premium-holder" state="state-3" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-3", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Local proof had an invalid response shape");
    third.unmount();
  });

  it("contains witness JSON parse failures and non-Error proof failures", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => { throw new Error("invalid json"); } }));
    const { unmount } = render(<LoginSurface gateId="premium-holder" state="state-json" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-json", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("credential witness service is unavailable");
    unmount();

    let resolveCredential!: (value: unknown) => void;
    const pending = new Promise<unknown>((resolve) => { resolveCredential = resolve; });
    loadCredential.mockReturnValueOnce(pending);
    const late = render(<LoginSurface gateId="premium-holder" state="state-late" hostOrigin="https://app-a.veilpass.dev" />);
    late.unmount();
    resolveCredential({ gateId: "premium-holder" });
    await Promise.resolve();
    await Promise.resolve();

    let rejectCredential!: (error: unknown) => void;
    loadCredential.mockReturnValueOnce(new Promise((_resolve, reject) => { rejectCredential = reject; }));
    const failedLate = render(<LoginSurface gateId="premium-holder" state="state-failed-late" hostOrigin="https://app-a.veilpass.dev" />);
    failedLate.unmount();
    rejectCredential(new Error("storage closed"));
    await Promise.resolve();
    await Promise.resolve();
  });

  it("uses a safe fallback for non-Error proof failures", async () => {
    const opener = { postMessage: vi.fn() };
    Object.defineProperty(window, "opener", { configurable: true, value: opener });
    loadCredential.mockResolvedValue({ gateId: "premium-holder", epoch: 1, commitment: "1".repeat(64) });
    proveMembership.mockRejectedValueOnce("worker crashed");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({
      credentialRoot: "7".repeat(64), leafIndex: 1, leafNonce: "8".repeat(64), merklePath: Array(16).fill("9".repeat(64)), pathIsRight: Array(16).fill(true), revocationHash: "a".repeat(64),
    }) }));
    render(<LoginSurface gateId="premium-holder" state="state-worker-error" hostOrigin="https://app-a.veilpass.dev" />);
    await screen.findByText(/usually takes under a minute/);
    window.dispatchEvent(new MessageEvent("message", {
      origin: "https://app-a.veilpass.dev", source: opener as unknown as Window,
      data: { type: "veilpass:challenge", state: "state-worker-error", challenge: { gateId: "premium-holder", origin: "https://app-a.veilpass.dev" } },
    }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Local proof generation failed");
  });
});
