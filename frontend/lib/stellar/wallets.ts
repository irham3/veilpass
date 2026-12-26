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
  signMessage(message: string, options: SigningOptions): Promise<WalletAnswer<{ signedMessage: string; signerAddress: string }>>;
  signTransaction(request: { xdr: string; opts: SigningOptions }): Promise<WalletAnswer<{ signedTxXdr: string }>>;
}

declare global {
  interface Window {
    xBullSDK?: XBullSdk;
  }
}

function xBullSdk(): XBullSdk {
  if (!window.xBullSDK) throw new Error("xBull was removed or turned off. Reload this page, then try again.");
  return window.xBullSDK;
}

/** Never asked for its network: xBull 1.40.0 answered that with an empty error on a real, connected wallet. */
const xBull: EnrollmentWallet = {
  id: "xbull",
  name: "xBull",
  installUrl: "https://chromewebstore.google.com/detail/xbull-wallet/omajpeaffjgmlpmhbfdjepdejoemifpe",
  isAvailable: async () => window.xBullSDK !== undefined,
  getAddress: () => xBullSdk().getAddress(),
  signMessage: (message, address) => xBullSdk().signMessage(message, signingOptions(address)),
  signTransaction: (xdr, address) => xBullSdk().signTransaction({ xdr, opts: signingOptions(address) }),
};

/** Add a wallet only after a person approved it and `verifyStellarMessageSignature` accepted its signature. */
export const enrollmentWallets: readonly [EnrollmentWallet, ...EnrollmentWallet[]] = [varial, xBull];
