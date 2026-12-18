import { cn } from "@/lib/utils";
import { stellarNetwork } from "@/lib/stellar/network";

/** The network a "Switch to" link leads to. */
export const peerNetworkLabel = stellarNetwork.isMainnet ? "Testnet" : "Mainnet";

/**
 * Names the Stellar network this origin serves. Testnet carries the caution dot because its
 * balances are not real; Mainnet stays quiet, the way wallets and explorers mark the two.
 */
export function NetworkBadge({ tone = "dark", switchHref, className }: { tone?: "dark" | "light"; switchHref?: string | null; className?: string }) {
  const muted = tone === "dark" ? "text-paper-200" : "text-ink-600";
  return (
    <p className={cn("flex min-w-0 items-center gap-x-3 text-sm", muted, className)}>
      <span className="inline-flex items-center gap-2 whitespace-nowrap">
        <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", stellarNetwork.isMainnet ? "bg-signal-600" : "bg-caution-400")} />
        <span className={tone === "dark" ? "text-paper-50" : "text-ink-950"}>{stellarNetwork.isMainnet ? "Mainnet beta" : "Testnet"}</span>
        {stellarNetwork.isMainnet ? null : <span className="hidden sm:inline">· test XLM only</span>}
      </span>
      {switchHref ? (
        <a href={switchHref} className="inline-flex min-h-11 items-center whitespace-nowrap underline underline-offset-4 transition-colors duration-150 ease-veil hover:text-current">
          Switch to {peerNetworkLabel}
        </a>
      ) : null}
    </p>
  );
}
