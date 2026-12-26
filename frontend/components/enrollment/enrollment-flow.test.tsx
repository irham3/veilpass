// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { isConnected, requestAccess, getNetworkDetails, signMessage, signTransaction, changeTrust, loadCredential, saveCredential, assertCredentialStorageWritable, requestPersistentStorage, createCredentialSecrets, replace, server, builder, mockTransactionBuilder } = vi.hoisted(() => {
  const transaction = { toXDR: () => "unsigned-xdr" };
  const builder = {
    addOperation: vi.fn().mockReturnThis(),
    setTimeout: vi.fn().mockReturnThis(),
    build: vi.fn(() => transaction),
  };
  const server = {
    loadAccount: vi.fn(async () => ({ account: "fixture" })),
    submitTransaction: vi.fn(async () => ({ hash: "trustline-tx" })),
  };
  const mockTransactionBuilder = Object.assign(
    vi.fn(function TransactionBuilder() { return builder; }),
    { fromXDR: vi.fn(() => transaction) },
  );
  return {
    isConnected: vi.fn(),
    requestAccess: vi.fn(),
    getNetworkDetails: vi.fn(),
    signMessage: vi.fn(),
    signTransaction: vi.fn(),
    changeTrust: vi.fn((value) => ({ type: "changeTrust", ...value })),
    loadCredential: vi.fn(),
    saveCredential: vi.fn(),
    assertCredentialStorageWritable: vi.fn(),
    requestPersistentStorage: vi.fn(),
    createCredentialSecrets: vi.fn(),
    replace: vi.fn(),
    server,
    builder,
    mockTransactionBuilder,
  };
});

vi.mock("@stellar/varial-sdk", () => ({ isConnected, requestAccess, getNetworkDetails, signMessage, signTransaction }));
vi.mock("@stellar/stellar-sdk", () => ({
  Asset: class Asset { constructor(readonly code: string, readonly issuer: string) {} },
  Horizon: { Server: vi.fn(function Server() { return server; }) },
  Networks: { TESTNET: "Test SDF Network ; September 2015" },
  Operation: { changeTrust },
  TransactionBuilder: mockTransactionBuilder,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace }) }));
vi.mock("@/packages/credential/src/store", () => ({ loadCredential, saveCredential, assertCredentialStorageWritable, requestPersistentStorage }));
vi.mock("@/packages/proof/src/noir", () => ({ createCredentialSecrets, warmProver: vi.fn() }));

import { enrollmentButtonLabel, enrollmentIssueMessage } from "./enrollment-flow";

describe("Varial enrollment recovery", () => {
  it("turns enrollment API failures into actionable, non-alarming guidance", () => {
    expect(enrollmentIssueMessage("Varial", "SERVICE_UNAVAILABLE", "req-123")).toContain("no funds were moved");
    expect(enrollmentIssueMessage("Varial", "SERVICE_UNAVAILABLE", "req-123")).toContain("req-123");
    expect(enrollmentIssueMessage("Varial", "SERVICE_UNAVAILABLE")).not.toContain("Support reference:");
    expect(enrollmentIssueMessage("Varial", "CHALLENGE_SPENT")).toContain("fresh request");
    expect(enrollmentIssueMessage("Varial", "PROOF_INVALID")).toContain("selected Varial account");
    expect(enrollmentIssueMessage("Varial", "ORIGIN_MISMATCH")).toContain("untrusted origin");
    expect(enrollmentIssueMessage("Varial", "RATE_LIMITED")).toContain("Try again tomorrow");
    expect(enrollmentIssueMessage("Varial", "UNKNOWN")).toContain("fresh request");
  });

  it("names the step the enrollment button is waiting on", () => {
    expect(enrollmentButtonLabel({ complete: false, busy: true, phase: "connecting", usesNativeXlm: true, walletName: "Varial" })).toBe("Waiting for Varial…");
    expect(enrollmentButtonLabel({ complete: false, busy: true, phase: "signing", usesNativeXlm: true, walletName: "Varial" })).toBe("Approve the message in Varial…");
    expect(enrollmentButtonLabel({ complete: false, busy: true, phase: "issuing", usesNativeXlm: true, walletName: "Varial" })).toBe("Finishing enrollment…");
    expect(enrollmentButtonLabel({ complete: false, busy: true, phase: "saving", usesNativeXlm: false, walletName: "Varial" })).toBe("Finishing enrollment…");
    expect(enrollmentButtonLabel({ complete: false, busy: true, phase: "checking", usesNativeXlm: true, walletName: "Varial" })).toBe("Checking wallet…");
    expect(enrollmentButtonLabel({ complete: false, busy: false, phase: "ready", usesNativeXlm: false, walletName: "Varial" })).toBe("Enroll this wallet");
    expect(enrollmentButtonLabel({ complete: true, busy: false, phase: "complete", usesNativeXlm: true, walletName: "Varial" })).toBe("Credential enrolled");
  });
});

const nativeRule = { type: "native" as const, code: "XLM", minimum: 1 };
const creditRule = { type: "credit" as const, code: "VPT", issuer: "GISSUER", minimum: 1 };
const issuedCredential = {
  gateId: "premium-holder",
  epoch: 1,
  commitment: "1".repeat(64),
  credentialRoot: "3".repeat(64),
  leafIndex: 0,
  leafNonce: "4".repeat(64),
  merklePath: Array.from({ length: 16 }, () => "5".repeat(64)),
  pathIsRight: Array.from({ length: 16 }, () => false),
  revocationHash: "6".repeat(64),
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  issuerPublicKey: "GISSUER",
  issuerSignature: Buffer.from("signature").toString("base64"),
};
const address = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
function approveDisclosure() {
  fireEvent.click(screen.getAllByRole("checkbox").at(-1)!);
}

beforeEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  isConnected.mockReset().mockResolvedValue({ isConnected: true });
  requestAccess.mockReset().mockResolvedValue({ address });
  getNetworkDetails.mockReset().mockResolvedValue({ networkPassphrase: "Test SDF Network ; September 2015" });
  signMessage.mockReset().mockResolvedValue({ signedMessage: "signed", signerAddress: address });
  signTransaction.mockReset().mockResolvedValue({ signedTxXdr: "signed-xdr" });
  server.loadAccount.mockReset().mockResolvedValue({ account: "fixture" });
  server.submitTransaction.mockReset().mockResolvedValue({ hash: "trustline-tx" });
  changeTrust.mockClear();
  builder.addOperation.mockClear().mockReturnThis();
  builder.setTimeout.mockClear().mockReturnThis();
  builder.build.mockClear();
  mockTransactionBuilder.mockClear();
  mockTransactionBuilder.fromXDR.mockClear();
  loadCredential.mockReset().mockResolvedValue(null);
  saveCredential.mockReset().mockResolvedValue(undefined);
  assertCredentialStorageWritable.mockReset().mockResolvedValue(undefined);
  requestPersistentStorage.mockReset().mockResolvedValue(true);
  createCredentialSecrets.mockReset().mockResolvedValue({ subjectSecret: "secret", credentialSalt: "2".repeat(64), commitment: "1".repeat(64) });
  replace.mockReset();
});
afterEach(() => cleanup());

describe("enrollment interaction", () => {
  it("requires the privacy disclosure before enabling enrollment", () => {
    render(<EnrollmentFlow assetRule={nativeRule} />);
    expect(screen.getByRole("button", { name: "Connect Varial and enroll" })).toBeDisabled();
    approveDisclosure();
    expect(screen.getByRole("button", { name: "Connect Varial and enroll" })).toBeEnabled();
    expect(screen.getByText("A wallet with at least 1 XLM on Stellar Testnet. No swap, purchase or custom asset.")).toBeInTheDocument();
  });

  it("sends an enrolled browser onward instead of asking it to enroll again", async () => {
    loadCredential.mockResolvedValue({ expiresAt: "2099-01-01T00:00:00.000Z" });
    render(<EnrollmentFlow assetRule={nativeRule} returnTo="/login?state=1" />);
    expect(await screen.findByRole("heading", { name: "This browser is already enrolled" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to login" })).toHaveAttribute("href", "/login?state=1");
  });

  it("still offers enrollment when browser storage cannot be read", async () => {
    loadCredential.mockRejectedValue(new Error("blocked"));
    render(<EnrollmentFlow assetRule={nativeRule} />);
    await act(async () => undefined);
    expect(screen.getByRole("button", { name: "Connect Varial and enroll" })).toBeInTheDocument();
  });

  it("does not trust an expired credential", async () => {
    loadCredential.mockResolvedValue({ expiresAt: "2020-01-01T00:00:00.000Z" });
    render(<EnrollmentFlow assetRule={nativeRule} />);
    await act(async () => undefined);
    expect(screen.queryByRole("heading", { name: "This browser is already enrolled" })).not.toBeInTheDocument();
  });

  it("gives an actionable missing-wallet error without calling the issuer", async () => {
    isConnected.mockResolvedValue({ isConnected: false });
    vi.stubGlobal("fetch", vi.fn());
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText("Enrollment could not continue")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Install or download Varial/ })).toHaveAttribute("href", "https://varialwallet.com/");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("times out when Varial never completes account access", async () => {
    vi.useFakeTimers();
    try {
      requestAccess.mockReturnValue(new Promise(() => {}));
      render(<EnrollmentFlow assetRule={nativeRule} />);
      approveDisclosure();
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(requestAccess).toHaveBeenCalledOnce();
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(screen.getByText(/Varial did not return an account/)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("enrolls with xBull and never calls Varial", async () => {
    const xBullSignMessage = vi.fn(async () => ({ signedMessage: "xbull-signature", signerAddress: address }));
    vi.stubGlobal("xBullSDK", undefined);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge", message: "message", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    fireEvent.click(screen.getByRole("radio", { name: "xBull" }));
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect xBull and enroll" }));
    expect(await screen.findByText("xBull was not found. Install or unlock xBull, then try again.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Install or download xBull" })).toHaveAttribute("href", expect.stringContaining("chromewebstore.google.com/detail/xbull-wallet/"));

    vi.stubGlobal("xBullSDK", {
      getAddress: async () => ({ address }),
      getNetwork: async () => ({ error: { code: -1, message: {} } }),
      signMessage: xBullSignMessage,
    });
    fireEvent.click(screen.getByRole("button", { name: "Connect xBull and enroll" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(JSON.parse(fetchMock.mock.calls[2][1].body)).toMatchObject({ address, signature: "xbull-signature" });
    expect(isConnected).not.toHaveBeenCalled();
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("recovers from unavailable Varial, rejected account access, and network lookup errors", async () => {
    isConnected.mockResolvedValueOnce({ isConnected: false, error: "extension unavailable" });
    vi.stubGlobal("fetch", vi.fn());
    const first = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByRole("link", { name: /Install or download Varial/ })).toBeInTheDocument();
    first.unmount();

    requestAccess.mockResolvedValueOnce({ error: "account rejected" });
    const second = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText("Wallet access was rejected.")).toBeInTheDocument();
    second.unmount();

    getNetworkDetails.mockResolvedValueOnce({ error: "network unavailable" });
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/Switch Varial to Stellar Testnet/)).toBeInTheDocument();
  });

  it("rejects a wallet on the wrong network before eligibility or signing", async () => {
    getNetworkDetails.mockResolvedValue({ networkPassphrase: "Public Global Stellar Network ; September 2015" });
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText(/Switch Varial to Stellar Testnet/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("rejects a signature from a different account before sending it to the issuer", async () => {
    signMessage.mockResolvedValue({ signedMessage: "signed", signerAddress: "GOTHER" });
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-1", message: "one-time message", gateId: "premium-holder" }) }));
    const fetchMock = vi.mocked(fetch);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText(/Varial signed with a different account/)).toBeInTheDocument();
    expect(signMessage).toHaveBeenCalledWith("one-time message", expect.objectContaining({ address, networkPassphrase: "Test SDF Network ; September 2015" }));
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("surfaces the issuer support reference and permits a fresh retry", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-1", message: "one-time message", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "SERVICE_UNAVAILABLE", requestId: "req-public-1" }) }));
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText(/Support reference: req-public-1/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Connect Varial and enroll" })).toBeEnabled();
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("completes native XLM enrollment and stores a validated credential only in this browser", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-2", message: "signed enrollment", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/enrollment/eligibility",
      "/api/enrollment/challenge",
      "/api/enrollment/issue",
    ]);
    expect(saveCredential).toHaveBeenCalledWith(expect.objectContaining({
      ...issuedCredential,
      subjectSecret: "secret",
      credentialSalt: "2".repeat(64),
      storedAt: expect.any(String),
    }));
    // The salt stays in this browser: the issuer only receives the commitment.
    expect(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).not.toHaveProperty("credentialSalt");
    expect(screen.getByRole("link", { name: "Continue to App A" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continue to App B" })).toBeInTheDocument();
    expect(screen.getAllByText("Credential enrolled").length).toBeGreaterThan(0);
  });

  it("returns to the requested host after a successful enrollment", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "return-challenge", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential }));
    render(<EnrollmentFlow assetRule={nativeRule} returnTo="/login?state=state-1" />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText("Credential stored. Returning to private login…")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 550));
    expect(replace).toHaveBeenCalledWith("/login?state=state-1");
  });

  it("shows the balance recovery guidance before requesting a challenge", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ eligible: false }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText(/needs at least 1 XLM on Stellar Testnet/)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("funds an empty Testnet wallet with Friendbot, then enrolls it without connecting again", async () => {
    let friendbotCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.startsWith("https://friendbot.stellar.org/")) {
        friendbotCalls += 1;
        if (friendbotCalls === 1) throw new TypeError("Failed to fetch");
        return { ok: true };
      }
      if (url.endsWith("/eligibility")) return { ok: true, json: async () => ({ eligible: friendbotCalls === 2 }) };
      if (url.endsWith("/challenge")) return { ok: true, json: async () => ({ challengeId: "challenge", message: "message", gateId: "premium-holder" }) };
      return { ok: true, json: async () => issuedCredential };
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    fireEvent.click(await screen.findByRole("button", { name: "Get free test XLM and enroll" }));
    expect(await screen.findByText(/Friendbot did not add test XLM/)).toBeInTheDocument();
    expect(signMessage).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Get free test XLM and enroll" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([url]) => url === `https://friendbot.stellar.org/?addr=${address}`)).toHaveLength(2);
    expect(requestAccess).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Get free test XLM and enroll" })).not.toBeInTheDocument();
  });

  it("does not send a wallet to Friendbot twice while its new balance is still on the way", async () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ eligible: false }) })));
      render(<EnrollmentFlow assetRule={nativeRule} />);
      approveDisclosure();
      fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
      await act(async () => { await vi.runAllTimersAsync(); });
      fireEvent.click(screen.getByRole("button", { name: "Get free test XLM and enroll" }));
      await act(async () => { await vi.runAllTimersAsync(); });
      expect(screen.getByText(/balance has not appeared yet/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Get free test XLM and enroll" })).not.toBeInTheDocument();
      expect(signMessage).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports malformed issuer responses and rejected wallet access without saving credentials", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-3", message: "signed enrollment", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ unexpected: true }) }));
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/unexpected response shape/)).toBeInTheDocument();
    expect(saveCredential).not.toHaveBeenCalled();

    requestAccess.mockResolvedValue({ error: "user rejected" });
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getAllByRole("button", { name: "Connect Varial and enroll" }).at(-1)!);
    expect(await screen.findByText("Wallet access was rejected.")).toBeInTheDocument();
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("explains when the enrollment challenge no longer considers the selected account eligible", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "NOT_ELIGIBLE" }) }));
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/active Varial account needs at least 1 XLM/)).toBeInTheDocument();
    expect(signMessage).not.toHaveBeenCalled();
  });

  it("handles malformed eligibility and challenge responses without attempting signatures", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new Error("invalid json"); } });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/could not check this Testnet wallet/)).toBeInTheDocument();
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new Error("invalid json"); } });
    const second = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/issuer is not configured/)).toBeInTheDocument();
    expect(signMessage).not.toHaveBeenCalled();
    second.unmount();
  });

  it("shows native eligibility recovery and contains non-Error wallet failures", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ eligible: false }) });
    vi.stubGlobal("fetch", fetchMock);
    const { unmount } = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText(/This wallet needs at least 1 XLM on Stellar Testnet/)).toBeInTheDocument();
    unmount();

    requestAccess.mockRejectedValueOnce("wallet disconnected");
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText("Enrollment failed.")).toBeInTheDocument();
  });

  it("uses the custom-asset eligibility and enrollment recovery messages", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "NOT_ELIGIBLE" }) });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Enroll this wallet" }));
    expect(await screen.findByText(/This wallet does not yet have 1 VPT/)).toBeInTheDocument();
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "NOT_ELIGIBLE" }) });
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Enroll this wallet" }));
    expect(await screen.findByText(/active Varial account needs at least 1 VPT/)).toBeInTheDocument();
  });

  it("recovers from a rejected enrollment signature and a local credential-store failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-4", message: "sign me", gateId: "premium-holder" }) });
    vi.stubGlobal("fetch", fetchMock);
    signMessage.mockResolvedValueOnce({ error: "rejected" });
    const first = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText("Enrollment message signing was rejected.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "challenge-5", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    saveCredential.mockRejectedValueOnce(new Error("IndexedDB quota exceeded"));
    const second = render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
    expect(await screen.findByText("IndexedDB quota exceeded")).toBeInTheDocument();
    expect(screen.queryByText("Credential stored in this browser")).not.toBeInTheDocument();
    second.unmount();
  });

  it("copies custom asset details and keeps the control usable when clipboard access fails", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    render(<EnrollmentFlow assetRule={creditRule} />);
    fireEvent.click(screen.getByRole("button", { name: "Copy asset" }));
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith("VPT:GISSUER");

    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) } });
    fireEvent.click(screen.getByRole("button", { name: "Copied" }));
    expect(await screen.findByRole("button", { name: "Copy asset" })).toBeInTheDocument();
  });

  it("enrolls an already eligible credit-asset wallet without preparing or issuing demo funds", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "credit-challenge", message: "credit enrollment", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/enrollment/eligibility",
      "/api/enrollment/challenge",
      "/api/enrollment/issue",
    ]);
    expect(screen.getByText(/At least 1 VPT, a free Testnet asset/)).toBeInTheDocument();
    expect(screen.getByText("VPT:GISSUER")).toBeInTheDocument();
  });

  it("explains when a custom-asset demo claim has hit the daily service limit", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "claim-challenge", message: "wallet claim" }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "RATE_LIMITED" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));

    expect(await screen.findByText("The Testnet demo wallet limit has been reached. Try again tomorrow or contact the demo operator.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/enrollment/eligibility",
      "/api/demo-asset/challenge",
      "/api/demo-asset/issue",
    ]);
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("continues enrollment after a concurrent asset claim and safely reports generic issue failures", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "claim-race", message: "wallet claim" }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "ASSET_CLAIMED" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "enroll-after-claim", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(saveCredential).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it("continues after a concurrent claim when the balance appears before the retry", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "ASSET_CLAIMED" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "race-enrollment", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("handles generic claim challenge errors and incomplete signed-message results", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "SERVICE_UNAVAILABLE" }) });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText("The demo asset service is temporarily unavailable. Try again in a moment.")).toBeInTheDocument();
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "incomplete-signature", message: "sign me" }) });
    signMessage.mockResolvedValueOnce({ signedMessage: "", signerAddress: address });
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText("Demo asset claim signing was rejected.")).toBeInTheDocument();
  });

  it("uses the Buffer signature path and finishes a claim won by another request", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "claim-race", message: "wallet claim" }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "ASSET_CLAIMED" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "after-race", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    signMessage.mockResolvedValueOnce({ signedMessage: Buffer.from("wallet claim"), signerAddress: address });
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/demo-asset/issue", expect.objectContaining({ body: expect.stringContaining(Buffer.from("wallet claim").toString("base64")) }));
  });

  it("reports a generic unsafe issuance response without claiming enrollment", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "claim-generic", message: "wallet claim" }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "SERVICE_UNAVAILABLE" }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText("The demo asset could not be issued safely. Wait a moment and check the wallet again before retrying.")).toBeInTheDocument();
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("contains non-Error failures from demo wallet services", async () => {
    requestAccess.mockRejectedValueOnce("wallet disconnected");
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText("Demo wallet setup failed.")).toBeInTheDocument();
  });

  it("keeps the wallet out of enrollment until the newly issued balance is indexed", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "indexing-claim", message: "wallet claim" }) })
        .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) })
        .mockResolvedValue({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) });
      vi.stubGlobal("fetch", fetchMock);
      render(<EnrollmentFlow assetRule={creditRule} />);
      approveDisclosure();
      fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
      await act(async () => { await vi.runAllTimersAsync(); });
      expect(screen.getByText(/The demo balance was sent but Testnet has not indexed it yet/)).toBeInTheDocument();
      expect(saveCredential).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("requires an approved trustline and reports a still-unindexed balance", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: false }) });
    vi.stubGlobal("fetch", fetchMock);
    signTransaction.mockResolvedValueOnce({ error: "rejected" });
    const first = render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText("Trustline approval was rejected.")).toBeInTheDocument();
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: false }) })
      .mockResolvedValue({ ok: true, json: async () => ({ eligible: false, hasTrustline: false }) });
    signTransaction.mockResolvedValue({ signedTxXdr: "signed-xdr" });
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText(/trustline is still being indexed/, {}, { timeout: 15_000 })).toBeInTheDocument();
  }, 20_000);

  it("stops when the demo claim challenge is spent or still needs an indexed trustline", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "ASSET_TRUSTLINE_REQUIRED" }) });
    vi.stubGlobal("fetch", fetchMock);
    const first = render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText(/did not publish the VPT trustline yet/)).toBeInTheDocument();
    first.unmount();

    fetchMock.mockReset()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "ASSET_CLAIMED" }) })
      .mockResolvedValue({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) });
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));
    expect(await screen.findByText(/already used its one-time VPT Testnet setup/, {}, { timeout: 15_000 })).toBeInTheDocument();
  }, 20_000);

  it("creates the configured custom-asset trustline before issuing a demo claim", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: false }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: false, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "claim-challenge", message: "wallet claim" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ ok: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true, hasTrustline: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "credit-challenge", message: "credit enrollment", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    render(<EnrollmentFlow assetRule={creditRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Prepare demo wallet" }));

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(server.loadAccount).toHaveBeenCalledWith(address);
    expect(changeTrust).toHaveBeenCalledWith({ asset: expect.objectContaining({ code: "VPT", issuer: "GISSUER" }) });
    expect(mockTransactionBuilder).toHaveBeenCalledWith({ account: "fixture" }, expect.objectContaining({ networkPassphrase: "Test SDF Network ; September 2015" }));
    expect(signTransaction).toHaveBeenCalledWith("unsigned-xdr", expect.objectContaining({ address }));
    expect(server.submitTransaction).toHaveBeenCalledWith(expect.anything());
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "/api/enrollment/eligibility",
      "/api/enrollment/eligibility",
      "/api/demo-asset/challenge",
      "/api/demo-asset/issue",
      "/api/enrollment/eligibility",
      "/api/enrollment/challenge",
      "/api/enrollment/issue",
    ]);
    expect(saveCredential).toHaveBeenCalledOnce();
  });
});

describe("renewing a credential in the same browser", () => {
  const sameTag = "GAAAAA…AAAWHF";
  const storedCredential = (walletTag?: string) => ({ ...issuedCredential, subjectSecret: "kept-secret", credentialSalt: "8".repeat(64), storedAt: "2026-11-01T00:00:00.000Z", ...(walletTag ? { walletTag } : {}) });
  function stubIssuer() {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "renew-challenge", message: "renew me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }
  function startEnrollment() {
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));
  }

  it("keeps the secret for the same wallet without asking, and never sends it or the tag", async () => {
    loadCredential.mockResolvedValue(storedCredential(sameTag));
    const fetchMock = stubIssuer();
    startEnrollment();

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(createCredentialSecrets).toHaveBeenCalledWith({ subjectSecret: "kept-secret" });
    expect(screen.queryByRole("heading", { name: "Replace the credential in this browser?" })).not.toBeInTheDocument();
    expect(saveCredential).toHaveBeenCalledWith(expect.objectContaining({ walletTag: sameTag }));
    expect(Object.keys(JSON.parse(String(fetchMock.mock.calls[2][1]?.body))).sort()).toEqual(["address", "challengeId", "commitment", "gateId", "message", "signature"]);
    for (const [, init] of fetchMock.mock.calls) {
      expect(String(init?.body)).not.toContain("kept-secret");
      expect(String(init?.body)).not.toContain(sameTag);
    }
  });

  it("makes a new secret when the stored credential cannot be read", async () => {
    loadCredential.mockRejectedValue(new Error("blocked"));
    stubIssuer();
    startEnrollment();

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(createCredentialSecrets).toHaveBeenCalledWith(undefined);
  });

  it("asks before a different wallet replaces the credential, and Cancel changes nothing", async () => {
    loadCredential.mockResolvedValue(storedCredential("GBBBBB…BBBXYZ"));
    stubIssuer();
    startEnrollment();

    expect(await screen.findByRole("heading", { name: "Replace the credential in this browser?" })).toBeInTheDocument();
    expect(screen.getByText(/wallet GBBBBB…BBBXYZ\. Enrolling GAAAAA…AAAWHF replaces it/)).toBeInTheDocument();
    // An effect moves the focus just after the prompt appears.
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus());
    expect(signMessage).not.toHaveBeenCalled();
    expect(createCredentialSecrets).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    expect(await screen.findByText("Enrollment cancelled. The credential in this browser is unchanged.")).toBeInTheDocument();
    expect(signMessage).not.toHaveBeenCalled();
    expect(saveCredential).not.toHaveBeenCalled();
  });

  it("makes a new secret when the user chooses to replace the credential with another wallet", async () => {
    loadCredential.mockResolvedValue(storedCredential("GBBBBB…BBBXYZ"));
    stubIssuer();
    startEnrollment();
    fireEvent.click(await screen.findByRole("button", { name: "Replace it" }));

    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(createCredentialSecrets).toHaveBeenCalledWith(undefined);
    expect(saveCredential).toHaveBeenCalledWith(expect.objectContaining({ subjectSecret: "secret", walletTag: sameTag }));
  });

  it("asks about a credential saved before wallet tags, and keeps the secret only for the same wallet", async () => {
    loadCredential.mockResolvedValue(storedCredential());
    stubIssuer();
    startEnrollment();
    expect(await screen.findByRole("heading", { name: "Is this the same wallet as before?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Same wallet, keep my ID" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(createCredentialSecrets).toHaveBeenCalledWith({ subjectSecret: "kept-secret" });
    cleanup();

    createCredentialSecrets.mockClear();
    stubIssuer();
    startEnrollment();
    fireEvent.click(await screen.findByRole("button", { name: "Different wallet, new ID" }));
    expect(await screen.findByRole("heading", { name: "You are enrolled" })).toBeInTheDocument();
    expect(createCredentialSecrets).toHaveBeenCalledWith(undefined);
  });
});
describe("checking browser storage before the wallet", () => {
  it.each([
    ["Connect Varial and enroll", nativeRule],
    ["Prepare demo wallet", creditRule],
  ] as const)("stops before any wallet prompt when storage is unusable (%s)", async (buttonName, rule) => {
    assertCredentialStorageWritable.mockRejectedValue(new Error("blocked"));
    vi.stubGlobal("fetch", vi.fn());
    render(<EnrollmentFlow assetRule={rule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: buttonName }));

    expect(await screen.findByText(/Nothing was issued/)).toBeInTheDocument();
    expect(isConnected).not.toHaveBeenCalled();
    expect(requestAccess).not.toHaveBeenCalled();
    expect(signMessage).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("warns on completion when the browser may evict the credential", async () => {
    requestPersistentStorage.mockResolvedValue(false);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ eligible: true }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ challengeId: "evict-challenge", message: "sign me", gateId: "premium-holder" }) })
      .mockResolvedValueOnce({ ok: true, json: async () => issuedCredential }));
    render(<EnrollmentFlow assetRule={nativeRule} />);
    approveDisclosure();
    fireEvent.click(screen.getByRole("button", { name: "Connect Varial and enroll" }));

    expect(await screen.findByText(/may delete this credential if it runs low on space/)).toBeInTheDocument();
  });
});

import { EnrollmentFlow } from "./enrollment-flow";
