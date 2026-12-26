import * as lobstrSdk from "@lobstrco/signer-extension-api";
import * as varialSdk from "@stellar/varial-sdk";

import { stellarNetwork } from "./network";

/** A SEP-43 answer: the fields it promises, or an error the wallet describes in its own way. */
type WalletAnswer<T> = Partial<T> & { error?: unknown };

/** What enrollment needs from a wallet. Nothing here is trusted: the issuer checks the SEP-53 signature itself. */
export interface EnrollmentWallet {
  id: string;
  name: string;
  installUrl: string;
  isAvailable(): Promise<boolean>;
  getAddress(): Promise<WalletAnswer<{ address: string }>>;
  /** Missing when the wallet cannot say. The issuer still checks the balance on its own network. */
  getNetwork?(): Promise<WalletAnswer<{ networkPassphrase: string }>>;
  /** `signedMessage` is the base64 signature. */
  signMessage(message: string, address: string): Promise<WalletAnswer<{ signedMessage: string; signerAddress: string }>>;
  signTransaction(xdr: string, address: string): Promise<WalletAnswer<{ signedTxXdr: string }>>;
}

/** For wallets that reject where SEP-43 answers with an error. */
const answer = <T>(request: Promise<T>): Promise<T | { error: unknown }> => request.catch((error: unknown) => ({ error }));

const signingOptions = (address: string) => ({ networkPassphrase: stellarNetwork.passphrase, address });

const varial: EnrollmentWallet = {
  id: "varial",
  name: "Varial",
  installUrl: "https://varialwallet.com/",
  async isAvailable() {
    const connection = await varialSdk.isConnected();
    return connection.isConnected && !connection.error;
  },
  getAddress: () => varialSdk.requestAccess(),
  getNetwork: () => varialSdk.getNetworkDetails(),
  async signMessage(message, address) {
    const { signedMessage, signerAddress, error } = await varialSdk.signMessage(message, signingOptions(address));
    // Older extensions answer with the signature bytes instead of base64 text.
    return { signedMessage: typeof signedMessage === "string" ? signedMessage : signedMessage?.toString("base64"), signerAddress, error };
  },
  signTransaction: (xdr, address) => varialSdk.signTransaction(xdr, signingOptions(address)),
};

type SigningOptions = ReturnType<typeof signingOptions>;

/** The part of the object the xBull extension puts on the page that enrollment calls. */
interface XBullSdk {
  getAddress(): Promise<WalletAnswer<{ address: string }>>;
  getNetwork(): Promise<WalletAnswer<{ networkPassphrase: string }>>;
  signMessage(message: string, options: SigningOptions): Promise<WalletAnswer<{ signedMessage: string; signerAddress: string }>>;
  signTransaction(request: { xdr: string; opts: SigningOptions }): Promise<WalletAnswer<{ signedTxXdr: string }>>;
}

/** The part of the object the OneKey extension puts on the page that enrollment calls. */
interface OneKeyStellar {
  getAddress(): Promise<{ address: string }>;
  getNetwork(): Promise<{ networkPassphrase: string }>;
  signMessage(message: string, options: SigningOptions): Promise<{ signedMessage: string; signerAddress?: string }>;
  signTransaction(xdr: string, options: SigningOptions): Promise<{ signedTxXdr: string }>;
}

declare global {
  interface Window {
    xBullSDK?: XBullSdk;
    $onekey?: { stellar?: OneKeyStellar };
  }
}

function present<T>(pageObject: T | undefined, walletName: string): T {
  if (!pageObject) throw new Error(`${walletName} was removed or turned off. Reload this page, then try again.`);
  return pageObject;
}

const xBullSdk = () => present(window.xBullSDK, "xBull");
const oneKeyStellar = () => present(window.$onekey?.stellar, "OneKey");

const xBull: EnrollmentWallet = {
  id: "xbull",
  name: "xBull",
  installUrl: "https://chromewebstore.google.com/detail/xbull-wallet/omajpeaffjgmlpmhbfdjepdejoemifpe",
  isAvailable: async () => window.xBullSDK !== undefined,
  getAddress: () => xBullSdk().getAddress(),
  getNetwork: () => xBullSdk().getNetwork(),
  signMessage: (message, address) => xBullSdk().signMessage(message, signingOptions(address)),
  signTransaction: (xdr, address) => xBullSdk().signTransaction({ xdr, opts: signingOptions(address) }),
};

/** Signs messages for software accounts only. OneKey refuses them for hardware accounts. */
const oneKey: EnrollmentWallet = {
  id: "onekey",
  name: "OneKey",
  installUrl: "https://onekey.so/download/",
  isAvailable: async () => window.$onekey?.stellar !== undefined,
  getAddress: () => answer(oneKeyStellar().getAddress()),
  getNetwork: () => answer(oneKeyStellar().getNetwork()),
  signMessage: (message, address) => answer(oneKeyStellar().signMessage(message, signingOptions(address))),
  signTransaction: (xdr, address) => answer(oneKeyStellar().signTransaction(xdr, signingOptions(address))),
};

/** Takes no network or account. It asks the phone app, which signs with the account that was connected. */
const lobstr: EnrollmentWallet = {
  id: "lobstr",
  name: "LOBSTR",
  installUrl: "https://lobstr.co/signer-extension/",
  isAvailable: () => lobstrSdk.isConnected(),
  getAddress: () => answer(lobstrSdk.getPublicKey().then((address) => ({ address }))),
  signMessage: (message) => answer(lobstrSdk.signMessage(message).then((signed) => signed ?? {})),
  signTransaction: (xdr) => answer(lobstrSdk.signTransaction(xdr).then((signedTxXdr) => ({ signedTxXdr }))),
};

const onEveryNetwork = [varial, xBull, oneKey] as const;

/**
 * LOBSTR's client cannot choose or report a network and describes only the public one, so it is offered on Mainnet only.
 * Add a wallet only after a person approved a real enrollment with it and the issuer accepted the signature.
 */
export const enrollmentWallets: readonly [EnrollmentWallet, ...EnrollmentWallet[]] = stellarNetwork.isMainnet ? [...onEveryNetwork, lobstr] : onEveryNetwork;
