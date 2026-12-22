import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { ContractActions } from "@/components/dashboard/contract-actions";
import { CopyValue } from "@/components/dashboard/copy-value";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Paper } from "@/components/ticket/paper";
import { defaultGateId } from "@/lib/gate";
import { getStellarNetwork } from "@/lib/stellar/network";
import { readGateState } from "@/packages/shared/src/contract";
import type { StellarNetwork } from "@/packages/shared/src/network";


export const metadata: Metadata = {
  title: "Operator dashboard",
  description:
    `Read VeilPass public gate state and operator status from Stellar ${getStellarNetwork().label}.`,
  robots: {
    index: false,
    follow: false,
  },
};

type Gate = { owner: string; policyHash: string; root: string; epoch: number; updatedAt: string };

const formatUpdated = (date: Date) => `${new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(date)} UTC`;

async function loadGate(contractId: string, sourceAccount: string, { rpcUrl, passphrase }: StellarNetwork): Promise<{ gate: Gate | null; freshness: string }> {
  if (!contractId || !sourceAccount) return { gate: null, freshness: "Waiting for contract configuration" };
  try {
    const live = await readGateState({ contractId, sourceAccount, rpcUrl, networkPassphrase: passphrase, gateId: defaultGateId });
    const gate = { owner: live.owner, policyHash: Buffer.from(live.policy_hash).toString("hex"), root: Buffer.from(live.credential_root).toString("hex"), epoch: live.epoch, updatedAt: formatUpdated(new Date(Number(live.updated_at) * 1000)) };
    return { gate, freshness: "Read live from Stellar RPC" };
  } catch {
    return { gate: null, freshness: "Contract configured, but gate state could not be read" };
  }
}

export default async function DashboardPage() {
  await connection();

  const contractId = process.env.NEXT_PUBLIC_VEILPASS_CONTRACT_ID ?? "";
  const sourceAccount = process.env.NEXT_PUBLIC_VEILPASS_SOURCE_ACCOUNT ?? "";
  const network = getStellarNetwork();
  const { rpcUrl, label, explorerUrl } = network;
  const configured = Boolean(contractId && sourceAccount);
  const { gate, freshness } = await loadGate(contractId, sourceAccount, network);

  return (
    <>
      <SmoothScroll />
      <main className="registry on-light">
        <div className="reg-head">
          <h1>Gate registry</h1>
          <nav aria-label="Dashboard" className="row">
            <Link href="/dashboard/enroll" className="link">Enrollment</Link>
            <Link href="/docs/contract" className="link">Contract docs</Link>
            <form action="/dashboard"><button type="submit" className="btn dark">Refresh state</button></form>
          </nav>
        </div>

        <div className="gate">
          <Paper look="mint" perf="right" className="gate-main"><span>Gate</span><b>{defaultGateId}</b><span>on Stellar {label}</span><i data-seal="" /></Paper>
          <Paper look="mint" perf="left right" className="gate-epoch"><span>Epoch</span><b>{gate ? gate.epoch : "Unknown"}</b></Paper>
          <Paper look="ink" perf="left" className="gate-state">
            <span>Last updated on chain</span>
            <b>{gate?.updatedAt ?? "No live read"}</b>
            <span>{freshness}</span>
          </Paper>
        </div>

        <div className="reg-body">
          <section aria-labelledby="state-title">
            <h2 id="state-title">On-chain values</h2>
            <dl>
              <Value label="Contract ID" value={contractId} fallback="Not configured" href={`${explorerUrl}/contract/${contractId}`} />
              <Value label="Gate owner" value={gate?.owner} fallback="Not available" href={`${explorerUrl}/account/${gate?.owner}`} />
              <Value label="Policy hash" value={gate?.policyHash} fallback="Not available" />
              <Value label="Credential root" value={gate?.root} fallback="Not available" />
            </dl>
            <p className="fine">Routine login stays off-chain. Varial is used only for these administrative writes, and no secret key is requested or stored.</p>
          </section>
          <ContractActions contractId={contractId} rpcUrl={rpcUrl} configured={configured} gateId={defaultGateId} owner={gate?.owner} epoch={gate?.epoch} root={gate?.root} />
        </div>
      </main>
    </>
  );
}

function Value({ label, value, fallback, href }: { label: string; value?: string; fallback: string; href?: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {value ? (
          <>
            <code>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{value}<span className="sr-only"> (opens in a new tab)</span></a> : value}</code>
            <CopyValue label={label} value={value} />
          </>
        ) : <span>{fallback}</span>}
      </dd>
    </div>
  );
}
