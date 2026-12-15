import { cn } from "@/lib/utils";

import { landingLead, landingSection, landingTitle } from "./styles";
import { VeilScan } from "./veil-scan";

type Cell = { text: string; exposed?: boolean; withheld?: boolean; mono?: boolean; verdict?: boolean; muted?: boolean };

const rows: Array<{ label: string; wallet: Cell; veil: Cell }> = [
  { label: "Stellar wallet address", wallet: { text: "GBRP…6K2P", exposed: true, mono: true }, veil: { text: "Withheld", withheld: true } },
  { label: "Public account activity", wallet: { text: "Readable on any explorer", exposed: true }, veil: { text: "Withheld", withheld: true } },
  { label: "Same ID across apps", wallet: { text: "Yes, the address itself", exposed: true }, veil: { text: "No. One ID per origin" } },
  { label: "Gate eligibility verdict", wallet: { text: "Checked by the host" }, veil: { text: "eligible: true", verdict: true } },
  { label: "Returning-user ID", wallet: { text: "The address", muted: true }, veil: { text: "vp_appA_72f1", mono: true } },
];

const columns = ["Wallet login", "VeilPass"] as const;

function CellContent({ cell }: { cell: Cell }) {
  if (cell.verdict) {
    return <span className="inline-flex h-6 items-center rounded-md bg-signal-400 px-2 font-mono text-[0.8125rem] font-medium text-ink-950">{cell.text}</span>;
  }
  return (
    <span className={cn("inline-flex items-center gap-3", cell.mono && "font-mono", cell.muted && "text-ink-400")}>
      {cell.exposed && <span aria-hidden="true" className="size-1.75 shrink-0 rounded-full bg-alert-400" />}
      {cell.withheld && <span aria-hidden="true" className="h-3 w-14 shrink-0 rounded-[2px] bg-paper-200" />}
      {cell.text}
    </span>
  );
}

export function PayloadComparison() {
  return (
    <section id="host" aria-labelledby="comparison-title" className={landingSection}>
      <div className="mx-auto max-w-[76rem]">
        <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
          <h2 id="comparison-title" className={landingTitle}>
            The host learns one thing: whether you qualify
          </h2>
          <p className={landingLead}>
            Here is what a standard Stellar wallet login hands over, next to what VeilPass returns for the same eligibility check.
          </p>
        </div>

        <div className="mt-14">
        <VeilScan>
        <table className="w-full border-collapse text-base">
          <thead className="sr-only sm:not-sr-only">
            <tr>
              <th scope="col" className="w-[34%] pb-4 text-left text-sm font-medium text-ink-400">What the host can learn</th>
              <th scope="col" className="w-[33%] px-4 pb-4 text-left text-sm font-medium text-ink-400">{columns[0]}</th>
              <th scope="col" data-veil-column className="w-[33%] px-4 pb-4 text-left text-sm font-medium text-paper-50">{columns[1]}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="grid border-b border-paper-50/8 py-4 sm:table-row sm:py-0">
                <th scope="row" className="pb-2 text-left font-medium text-paper-50 sm:py-5 sm:font-normal">{row.label}</th>
                {([row.wallet, row.veil] as const).map((cell, index) => (
                  <td key={columns[index]} className={cn("py-1 text-paper-200 sm:px-4 sm:py-5", index === 1 && "sm:bg-paper-50/[0.025]")}>
                    <span className="mb-0.5 block font-mono text-xs text-ink-400 sm:hidden">{columns[index]}</span>
                    {index === 1 ? <span data-veil-cell className="inline-block"><CellContent cell={cell} /></span> : <CellContent cell={cell} />}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        </VeilScan>
        </div>
      </div>
    </section>
  );
}
