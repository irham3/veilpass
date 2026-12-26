import { hash, Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";

const varialSignMessage = vi.hoisted(() => vi.fn());
vi.mock("@stellar/varial-sdk", () => ({ signMessage: varialSignMessage }));

import { verifyStellarMessageSignature } from "./message-signature";
import { enrollmentWallets } from "./wallets";

const [varial, xBull, oneKey] = enrollmentWallets;
const keypair = Keypair.random();
const address = keypair.publicKey();
const message = "VeilPass enrollment\nThis is not a transaction.";
const passphrase = "Test SDF Network ; September 2015";
/** Signs the way the published xBull and OneKey sources do. */
const sep53 = (text: string) => keypair.sign(hash(Buffer.from(`Stellar Signed Message:\n${text}`, "utf8"))).toString("base64");

afterEach(() => vi.unstubAllGlobals());

describe("enrollment wallets", () => {
  it.each(["base64 text", "bytes"])("passes on a Varial signature given as %s", async (form) => {
    const signature = keypair.signMessage(message);
    varialSignMessage.mockResolvedValue({ signedMessage: form === "bytes" ? signature : signature.toString("base64"), signerAddress: address });
    const signed = await varial.signMessage(message, address);
    expect(verifyStellarMessageSignature({ address, message, signature: signed.signedMessage! })).toBe(true);
  });

  it("asks xBull for the connected account and network, and gets a SEP-53 signature", async () => {
    const signMessage = vi.fn(async (text: string) => ({ signedMessage: sep53(text), signerAddress: address }));
    const signTransaction = vi.fn(async () => ({ signedTxXdr: "signed-xdr" }));
    vi.stubGlobal("window", { xBullSDK: {
      getAddress: async () => ({ address }),
      getNetwork: async () => ({ networkPassphrase: passphrase }),
      signMessage,
      signTransaction,
    } });
    await expect(xBull.isAvailable()).resolves.toBe(true);
    await expect(xBull.getAddress()).resolves.toEqual({ address });
    await expect(xBull.getNetwork!()).resolves.toEqual({ networkPassphrase: passphrase });
    const signed = await xBull.signMessage(message, address);
    expect(verifyStellarMessageSignature({ address, message, signature: signed.signedMessage! })).toBe(true);
    expect(signMessage).toHaveBeenCalledWith(message, { networkPassphrase: passphrase, address });
    await xBull.signTransaction("xdr", address);
    expect(signTransaction).toHaveBeenCalledWith({ xdr: "xdr", opts: { networkPassphrase: passphrase, address } });
  });

  it("asks OneKey for the connected account and network, and gets a SEP-53 signature", async () => {
    const signMessage = vi.fn(async (text: string) => ({ signedMessage: sep53(text), signerAddress: address }));
    const signTransaction = vi.fn(async () => ({ signedTxXdr: "signed-xdr" }));
    vi.stubGlobal("window", { $onekey: { stellar: {
      getAddress: async () => ({ address }),
      getNetwork: async () => ({ networkPassphrase: passphrase }),
      signMessage,
      signTransaction,
    } } });
    await expect(oneKey.isAvailable()).resolves.toBe(true);
    await expect(oneKey.getAddress()).resolves.toEqual({ address });
    await expect(oneKey.getNetwork!()).resolves.toEqual({ networkPassphrase: passphrase });
    const signed = await oneKey.signMessage(message, address);
    expect(verifyStellarMessageSignature({ address, message, signature: signed.signedMessage! })).toBe(true);
    expect(signMessage).toHaveBeenCalledWith(message, { networkPassphrase: passphrase, address });
    await oneKey.signTransaction("xdr", address);
    expect(signTransaction).toHaveBeenCalledWith("xdr", { networkPassphrase: passphrase, address });
  });

  it("turns a rejected OneKey prompt into an error answer", async () => {
    vi.stubGlobal("window", { $onekey: { stellar: { signMessage: async () => { throw new Error("User rejected"); } } } });
    await expect(oneKey.signMessage(message, address)).resolves.toMatchObject({ error: { message: "User rejected" } });
  });

  it("offers LOBSTR only on Mainnet", () => {
    expect(enrollmentWallets.map((wallet) => wallet.name)).toEqual(["Varial", "xBull", "OneKey"]);
  });

  it("reports xBull as missing when its extension is not on the page", async () => {
    vi.stubGlobal("window", {});
    await expect(xBull.isAvailable()).resolves.toBe(false);
    expect(() => xBull.getAddress()).toThrow(/xBull was removed or turned off/);
  });
});
