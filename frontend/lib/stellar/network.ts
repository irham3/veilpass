import { Networks } from "@stellar/stellar-sdk";

export type StellarNetworkName = "TESTNET" | "PUBLIC";

export type StellarNetwork = {
  name: StellarNetworkName;
  isMainnet: boolean;
  label: "Testnet" | "Mainnet";
  passphrase: string;
  horizonUrl: string;
  rpcUrl: string;
  explorerUrl: string;
};

const presets = {
  TESTNET: { label: "Testnet", passphrase: Networks.TESTNET, horizonUrl: "https://horizon-testnet.stellar.org", rpcUrl: "https://soroban-testnet.stellar.org", explorerUrl: "https://stellar.expert/explorer/testnet" },
  // Mainnet has no default Soroban RPC: the operator must name a provider explicitly.
  PUBLIC: { label: "Mainnet", passphrase: Networks.PUBLIC, horizonUrl: "https://horizon.stellar.org", rpcUrl: "", explorerUrl: "https://stellar.expert/explorer/public" },
} as const;

/** Resolves one network from the declared name, failing closed on anything unknown or a mainnet without an RPC. */
export function resolveStellarNetwork(declared: string | undefined, rpcOverride?: string): StellarNetwork {
  const name = (declared?.trim().toUpperCase() || "TESTNET") as StellarNetworkName;
  const preset = presets[name];
  if (!preset) throw new Error("NEXT_PUBLIC_STELLAR_NETWORK must be TESTNET or PUBLIC");
  const rpcUrl = rpcOverride?.trim() || preset.rpcUrl;
  if (!rpcUrl) throw new Error("NEXT_PUBLIC_STELLAR_RPC_URL is required on PUBLIC");
  return { name, isMainnet: name === "PUBLIC", ...preset, rpcUrl };
}

// Literal reads so Next inlines the public values into client bundles. Server code calls this per use so runtime env wins.
export const getStellarNetwork = () => resolveStellarNetwork(process.env.NEXT_PUBLIC_STELLAR_NETWORK, process.env.NEXT_PUBLIC_STELLAR_RPC_URL);

export const stellarNetwork = getStellarNetwork();
