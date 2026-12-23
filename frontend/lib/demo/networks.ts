import { peerNetworkLinks, publicAppLinks } from "../public-app-links";
import { stellarNetwork } from "../stellar/network";

export type DemoNetwork = {
  key: "testnet" | "mainnet";
  label: string;
  /** The Stellar network name to pick in the wallet. */
  wallet: string;
  note: string;
  login: string;
  appA: string;
  appB: string;
};

const wording = {
  testnet: { label: "Testnet", wallet: "Testnet", note: "Free to try. Test XLM has no value." },
  mainnet: {
    label: "Mainnet beta",
    wallet: "Mainnet",
    note: "Needs at least 1 XLM in your own wallet. You sign one message and no XLM leaves it. Not formally audited yet.",
  },
} as const;

const own: DemoNetwork["key"] = stellarNetwork.isMainnet ? "mainnet" : "testnet";
const peer: DemoNetwork["key"] = stellarNetwork.isMainnet ? "testnet" : "mainnet";

const ownNetwork: DemoNetwork = { key: own, ...wording[own], login: publicAppLinks.login, appA: publicAppLinks.appA, appB: publicAppLinks.appB };

function peerNetwork(): DemoNetwork[] {
  const { login, appA, appB } = peerNetworkLinks;
  return login && appA && appB ? [{ key: peer, ...wording[peer], login, appA, appB }] : [];
}

/** The networks the demo guide can walk through, Testnet first. A deployment without a twin has one. */
export const demoNetworks = [ownNetwork, ...peerNetwork()].sort((a, b) => b.key.localeCompare(a.key));

/** The requested network, or this deployment's own when the request names none that exists. */
export function pickDemoNetwork(requested: unknown): DemoNetwork {
  return demoNetworks.find(({ key }) => key === requested) ?? ownNetwork;
}

export const demoPath = (key: DemoNetwork["key"]) => `/demo?network=${key}`;

/** Where the landing page sends people who want the real network. Null when this deployment has no Mainnet. */
export const mainnetDemoPath = demoNetworks.some(({ key }) => key === "mainnet") ? demoPath("mainnet") : null;
