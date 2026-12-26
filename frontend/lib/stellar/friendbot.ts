import type { StellarNetwork } from "../../packages/shared/src/network";

/** The Stellar Development Foundation's faucet for free test XLM. Mainnet has none. */
export function friendbotUrl(network: Pick<StellarNetwork, "isMainnet">): string | null {
  return network.isMainnet ? null : "https://friendbot.stellar.org";
}

/** Asks from the visitor's own browser: Friendbot limits requests by IP address, so one server would soon be refused for everyone. */
export async function requestTestnetXlm(url: string, address: string): Promise<void> {
  const answer = await fetch(`${url}/?addr=${encodeURIComponent(address)}`, { signal: AbortSignal.timeout(30_000) }).catch(() => null);
  if (!answer?.ok) throw new Error("Friendbot did not add test XLM. It may be busy, or this wallet may have used it already. Try again in a moment.");
}
