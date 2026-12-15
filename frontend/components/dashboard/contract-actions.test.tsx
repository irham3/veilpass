// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Networks } from "@stellar/stellar-sdk";
import { Buffer } from "buffer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { getNetwork, requestAccess, updateRoot, createGate, rotateEpoch, signAndSend } = vi.hoisted(() => ({
  getNetwork: vi.fn(), requestAccess: vi.fn(), updateRoot: vi.fn(), createGate: vi.fn(), rotateEpoch: vi.fn(), signAndSend: vi.fn(),
}));
vi.mock("@stellar/freighter-api", () => ({ getNetwork, requestAccess, signTransaction: vi.fn() }));
vi.mock("@/packages/contract-bindings/src", () => ({ Client: class {
  update_root = updateRoot;
  create_gate = createGate;
  rotate_epoch = rotateEpoch;
} }));

import { ContractActions } from "./contract-actions";

const props = { contractId: "CDENQIJD2CJJPBW74JQWF35SPRFK53XPF6FFFBJTD2UYESHI6I7CHYEK", rpcUrl: "https://soroban-testnet.stellar.org", configured: true, gateId: "premium-holder", epoch: 1, root: "00".repeat(32) };

beforeEach(() => {
  // Radix measures a checkbox inside a form; jsdom has no ResizeObserver.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  for (const fn of [getNetwork, requestAccess, updateRoot, createGate, rotateEpoch, signAndSend]) fn.mockReset();
  getNetwork.mockResolvedValue({ network: "TESTNET", networkPassphrase: Networks.TESTNET });
  requestAccess.mockResolvedValue({ address: "GTESTPUBLICADDRESS" });
  for (const fn of [updateRoot, createGate, rotateEpoch]) fn.mockResolvedValue({ signAndSend });
  signAndSend.mockResolvedValue({ result: { isErr: () => false }, sendTransactionResponse: { hash: "abc123" } });
});

const ZERO = "00".repeat(32);
const HEX_ERROR = "Enter exactly 32 bytes as 64 hex characters";
const open = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0, ctrlKey: false });
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const publish = () => { type("New credential root", `0x${ZERO}`); press("Publish root with Freighter"); };

describe("contract operation controls", () => {
  afterEach(cleanup);

  it("flags each invalid field before touching the wallet", () => {
    render(<ContractActions {...props} />);
    type("Gate ID", "   ");
    type("Current epoch", "1junk");
    press("Publish root with Freighter");
    expect(screen.getByText("Enter a valid gate ID (1–128 characters)")).toBeInTheDocument();
    expect(screen.getByText(HEX_ERROR)).toBeInTheDocument();
    expect(screen.getByText("Enter the gate's current epoch as a positive integer")).toBeInTheDocument();
    expect(getNetwork).not.toHaveBeenCalled();
  });

  it("disables writes without configuration and leaves an unknown epoch empty", () => {
    render(<ContractActions {...props} configured={false} epoch={undefined} />);
    expect(screen.getByRole("button", { name: "Publish root with Freighter" })).toBeDisabled();
    expect(screen.getByText("Add the public contract environment values to enable writes")).toBeInTheDocument();
    expect(screen.getByLabelText("Current epoch")).toHaveValue("");
  });

  it("publishes a root at the live epoch and links the transaction", async () => {
    render(<ContractActions {...props} />);
    type("Gate ID", " premium-holder ");
    publish();
    await waitFor(() => expect(updateRoot).toHaveBeenCalledWith(expect.objectContaining({ gate_id: "premium-holder", expected_epoch: 1, expected_root: Buffer.alloc(32), new_root: Buffer.alloc(32) })));
    expect(await screen.findByText("Confirmed on Stellar Testnet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "abc123" })).toHaveAttribute("href", "https://stellar.expert/explorer/testnet/tx/abc123");
  });

  it("creates a gate with separate policy and root values, then rotates it", async () => {
    render(<ContractActions {...props} />);
    open("Create gate");
    type("Credential root", ZERO);
    press("Create gate with Freighter");
    expect(screen.getByText(HEX_ERROR)).toBeInTheDocument();
    type("Policy hash", "11".repeat(32));
    press("Create gate with Freighter");
    await waitFor(() => expect(createGate).toHaveBeenCalledWith(expect.objectContaining({ owner: "GTESTPUBLICADDRESS", policy_hash: Buffer.alloc(32, 0x11), root: Buffer.alloc(32) })));
    await screen.findByText("Confirmed on Stellar Testnet");

    signAndSend.mockResolvedValueOnce({ result: { isErr: () => false }, sendTransactionResponse: {} });
    open("Rotate epoch");
    type("New credential root", ZERO);
    press("Rotate epoch with Freighter");
    expect(await screen.findByText("The transaction result had no hash; check its status before retrying")).toBeInTheDocument();
    expect(rotateEpoch).toHaveBeenCalledWith(expect.objectContaining({ expected_epoch: 1, new_root: Buffer.alloc(32) }));
  });

  it("flags a missing current root and a missing epoch on rotate", () => {
    render(<ContractActions {...props} root={undefined} epoch={undefined} />);
    expect(screen.getByText("The live root could not be read")).toBeInTheDocument();
    publish();
    expect(screen.getByText(HEX_ERROR)).toBeInTheDocument();
    expect(getNetwork).not.toHaveBeenCalled();
    open("Rotate epoch");
    type("New credential root", ZERO);
    press("Rotate epoch with Freighter");
    expect(screen.getByText("Enter the gate's current epoch as a positive integer")).toBeInTheDocument();
    expect(getNetwork).not.toHaveBeenCalled();
  });

  it("reports a contract rejection and offers no revoke operation the verifier would ignore", async () => {
    signAndSend.mockResolvedValue({ result: { isErr: () => true }, sendTransactionResponse: { hash: "abc123" } });
    render(<ContractActions {...props} />);
    expect(screen.queryByRole("tab", { name: "Revoke" })).not.toBeInTheDocument();
    publish();
    expect(await screen.findByText(/The contract rejected this Testnet transaction/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "abc123" })).not.toBeInTheDocument();
  });

  it.each([
    ["the wrong network", () => getNetwork.mockResolvedValue({ network: "PUBLIC", networkPassphrase: Networks.PUBLIC }), "Switch Freighter to Stellar Testnet before submitting"],
    ["rejected access", () => requestAccess.mockResolvedValue({ address: "" }), "Wallet access rejected"],
    ["a non-Error failure", () => signAndSend.mockRejectedValue("offline"), "Transaction failed"],
  ])("reports %s", async (_name, arrange, message) => {
    arrange();
    render(<ContractActions {...props} />);
    publish();
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("stops a wallet that does not own the gate before simulating", async () => {
    render(<ContractActions {...props} owner="GSOMEONEELSE" />);
    publish();
    expect(await screen.findByText(/not this gate's owner/)).toBeInTheDocument();
    expect(updateRoot).not.toHaveBeenCalled();
  });
});
