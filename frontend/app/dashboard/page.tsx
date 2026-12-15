import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";

import { ContractActions } from "@/components/dashboard/contract-actions";
import { CopyValue } from "@/components/dashboard/copy-value";
import { Reveal } from "@/components/motion/reveal";
import { SmoothScroll } from "@/components/motion/smooth-scroll";
import { Button } from "@/components/ui/button";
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
    <div className="min-h-[100dvh] bg-ink-950 text-paper-50">
      <SmoothScroll />
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 lg:py-14">
        <header className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <h1 className="text-3xl font-semibold tracking-[-0.03em] sm:text-5xl">Gate registry</h1>
            <p className="mt-3 text-paper-200"><code className="font-mono text-sm text-paper-50">{defaultGateId}</code> on Stellar {label}</p>
          </div>
          <nav aria-label="Dashboard" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
            <Link href="/dashboard/enroll" className="text-paper-200 underline-offset-4 hover:text-paper-50 hover:underline">Enrollment</Link>
            <Link href="/docs/contract" className="text-paper-200 underline-offset-4 hover:text-paper-50 hover:underline">Contract docs</Link>
            <form action="/dashboard"><Button type="submit" variant="outline">Refresh state</Button></form>
          </nav>
        </header>

        <Reveal>
          <dl className="mt-8 grid overflow-hidden rounded-xl border border-line-dark sm:grid-cols-[1fr_1.4fr_2fr] sm:divide-x sm:divide-line-dark">
            <Summary label="Epoch" value={gate ? String(gate.epoch) : "Unknown"} />
            <Summary label="Last updated on chain" value={gate?.updatedAt ?? "No live read"} />
            <div className="border-t border-line-dark p-4 sm:border-t-0">
              <dt className="text-sm text-paper-200">Status</dt>
              <dd className="mt-1 flex items-start gap-2.5 text-paper-50">
                <span aria-hidden="true" className={`mt-2 size-2 shrink-0 rounded-full ${gate ? "bg-signal-400" : "bg-alert-400"}`} />
                {freshness}
              </dd>
            </div>
          </dl>

          <div className="mt-6 grid items-start gap-6 lg:grid-cols-2">
            <section aria-labelledby="state-title" className="min-w-0">
              <h2 id="state-title" className="text-xl font-semibold tracking-[-0.02em]">On-chain values</h2>
              <dl className="mt-3">
                <Value label="Contract ID" value={contractId} fallback="Not configured" href={`${explorerUrl}/contract/${contractId}`} />
                <Value label="Gate owner" value={gate?.owner} fallback="Not available" href={`${explorerUrl}/account/${gate?.owner}`} />
                <Value label="Policy hash" value={gate?.policyHash} fallback="Not available" />
                <Value label="Credential root" value={gate?.root} fallback="Not available" />
              </dl>
              <p className="mt-4 text-sm leading-6 text-paper-200">Routine login stays off-chain. Freighter is used only for these administrative writes, and no secret key is requested or stored.</p>
            </section>
            <ContractActions contractId={contractId} rpcUrl={rpcUrl} configured={configured} gateId={defaultGateId} owner={gate?.owner} epoch={gate?.epoch} root={gate?.root} />
          </div>
        </Reveal>
      </main>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string }) {
  return (
    <div className="border-t border-line-dark p-4 first:border-t-0 sm:border-t-0">
      <dt className="text-sm text-paper-200">{label}</dt>
      <dd className="mt-1 tabular-nums text-paper-50">{value}</dd>
    </div>
  );
}

function Value({ label, value, fallback, href }: { label: string; value?: string; fallback: string; href?: string }) {
  return (
    <div className="border-b border-line-dark py-3">
      <dt className="text-sm text-paper-200">{label}</dt>
      <dd className="mt-1 flex items-start justify-between gap-3">
        {value ? (
          <>
            <span className="min-w-0 py-1 font-mono text-xs leading-6 text-paper-50 [overflow-wrap:anywhere]">
              {href ? <a href={href} target="_blank" rel="noopener noreferrer" className="underline decoration-paper-200/30 underline-offset-4 hover:decoration-signal-400">{value}<span className="sr-only"> (opens in a new tab)</span></a> : value}
            </span>
            <CopyValue label={label} value={value} />
          </>
        ) : <span className="py-1 text-sm text-paper-200">{fallback}</span>}
      </dd>
    </div>
  );
}
