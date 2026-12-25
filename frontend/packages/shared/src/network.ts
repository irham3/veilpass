export type StellarNetworkName = "TESTNET" | "PUBLIC";

export type StellarNetworkPreset = {
  label: "Testnet" | "Mainnet";
  passphrase: string;
  horizonUrl: string;
  /** Empty on Mainnet: the operator must choose a Soroban RPC provider. */
  rpcUrl: string;
  explorerUrl: string;
};

export type StellarNetwork = StellarNetworkPreset & { name: StellarNetworkName; isMainnet: boolean };

export const stellarNetworks: Readonly<Record<StellarNetworkName, StellarNetworkPreset>> = {
  TESTNET: {
    label: "Testnet",
    passphrase: "Test SDF Network ; September 2015",
    horizonUrl: "https://horizon-testnet.stellar.org",
    rpcUrl: "https://soroban-testnet.stellar.org",
    explorerUrl: "https://stellar.expert/explorer/testnet",
  },
  PUBLIC: {
    label: "Mainnet",
    passphrase: "Public Global Stellar Network ; September 2015",
    horizonUrl: "https://horizon.stellar.org",
    rpcUrl: "",
    explorerUrl: "https://stellar.expert/explorer/public",
  },
};

function isStellarNetworkName(value: string): value is StellarNetworkName {
  return value === "TESTNET" || value === "PUBLIC";
}

/** Resolves one network from its declared name. Throws when the name is missing or unknown, and on Mainnet without an RPC URL. */
export function resolveStellarNetwork(declared: string | undefined, rpcOverride?: string): StellarNetwork {
  const name = declared?.trim().toUpperCase();
  if (!name) throw new Error("Stellar network is not set. Choose TESTNET or PUBLIC");
  if (!isStellarNetworkName(name)) throw new Error("Stellar network must be TESTNET or PUBLIC");
  const preset = stellarNetworks[name];
  const rpcUrl = rpcOverride?.trim() || preset.rpcUrl;
  if (!rpcUrl) throw new Error("A Soroban RPC URL is required on PUBLIC");
  return { name, isMainnet: name === "PUBLIC", ...preset, rpcUrl };
}
