import Link from "next/link";

import { stellarNetwork } from "@/lib/stellar/network";

type NetworkKey = "testnet" | "mainnet";

const ownNetwork: NetworkKey = stellarNetwork.isMainnet ? "mainnet" : "testnet";
const peerNetwork: NetworkKey = stellarNetwork.isMainnet ? "testnet" : "mainnet";

/** The other network's name, for links that lead there. */
export const peerNetworkLabel = stellarNetwork.isMainnet ? "Testnet" : "Mainnet";

function Half({ network, href, current, inPage }: { network: NetworkKey; href?: string; current: boolean; inPage?: boolean }) {
  const label = network === "testnet" ? "Testnet" : <>Mainnet <span className="beta">beta</span></>;
  const shared = { className: `p-${network}`, "aria-current": current || undefined };
  if (!href) return <span {...shared}>{label}</span>;
  return inPage
    ? <Link href={href} replace scroll={false} {...shared}>{label}</Link>
    : <a href={href} {...shared}>{label}</a>;
}

/**
 * Both Stellar networks as the two halves of one ticket, with the current one filled in. They are
 * links, not an on/off toggle: each network is a separate site with its own credentials.
 */
export function NetworkPicker({ current, hrefs, inPage }: { current: NetworkKey; hrefs: Partial<Record<NetworkKey, string>>; inPage?: boolean }) {
  return (
    <nav className="net-switch" aria-label="Stellar network">
      {(["testnet", "mainnet"] as const).map((network) => (
        <Half key={network} network={network} href={hrefs[network]} current={network === current} inPage={inPage} />
      ))}
    </nav>
  );
}

/** Names the network this origin serves and, when it has a twin on the other network, links there. */
export function NetworkSwitch({ peerHref }: { peerHref?: string | null }) {
  if (peerHref) return <NetworkPicker current={ownNetwork} hrefs={{ [peerNetwork]: peerHref }} />;
  return <div className="net-switch net-single"><Half network={ownNetwork} current={false} /></div>;
}
