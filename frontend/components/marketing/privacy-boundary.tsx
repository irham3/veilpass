import { BrowserIcon } from "@phosphor-icons/react/dist/ssr/Browser";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { WalletIcon } from "@phosphor-icons/react/dist/ssr/Wallet";

import { landingLead, landingSection, landingTitle } from "./styles";

const parties = [
  {
    icon: WalletIcon,
    role: "Issuer",
    title: "Signs the credential",
    text: "Sees the Stellar address during enrollment and signs the credential.",
    holds: ["wallet address", "signature"],
  },
  {
    icon: ShieldCheckIcon,
    role: "VeilPass login",
    title: "Checks and scopes",
    text: "Checks eligibility against the Soroban gate and derives a private ID scoped to one origin.",
    holds: ["proof", "gate root", "origin"],
  },
  {
    icon: BrowserIcon,
    role: "Host dApp",
    title: "Gets the verdict",
    text: "Gets a scoped ID and a verdict without the wallet address. Its verification API still receives proof and public inputs, so it must never log them.",
    holds: ["vp_appA_72f1", "eligible"],
    withheld: "address",
  },
] as const;

export function PrivacyBoundary() {
  return (
    <section id="boundary" aria-labelledby="boundary-title" className={landingSection}>
      <div className="mx-auto max-w-[76rem]">
        <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
          <h2 id="boundary-title" className={landingTitle}>
            Who sees what, and where it stops
          </h2>
          <p className={landingLead}>
            Three parties touch a login. Only the issuer ever sees the address, and only during enrollment.
          </p>
        </div>

        <ol className="mt-14 grid overflow-hidden rounded-[1.125rem] border border-paper-50/8 lg:grid-cols-3">
          {parties.map((party) => {
            const Icon = party.icon;
            return (
              <li key={party.role} className="border-paper-50/8 px-6 pb-9 pt-8 not-first:border-t lg:px-7 lg:not-first:border-l lg:not-first:border-t-0">
                <p className="flex items-center gap-2.5 font-mono text-[0.8125rem] text-ink-400">
                  <Icon aria-hidden="true" size={18} className="text-paper-200" />
                  {party.role}
                </p>
                <h3 className="mt-5 text-[1.375rem] font-medium leading-[1.875rem]">{party.title}</h3>
                <p className="mt-3 text-base leading-[1.625rem] text-paper-200">{party.text}</p>
                <ul aria-label={`What the ${party.role} holds`} className="mt-6 flex flex-wrap gap-2">
                  {party.holds.map((item) => (
                    <li key={item} className="inline-flex h-7 items-center rounded-md border border-paper-50/8 bg-ink-900 px-2.5 font-mono text-xs text-paper-200">{item}</li>
                  ))}
                  {"withheld" in party && (
                    <li className="inline-flex h-7 items-center gap-2 rounded-md border border-paper-50/8 bg-ink-900 px-2.5 font-mono text-xs text-paper-200">
                      <span aria-hidden="true" className="h-2.5 w-10 rounded-[2px] bg-paper-200" />
                      <span className="sr-only">no </span>{party.withheld}
                    </li>
                  )}
                </ul>
              </li>
            );
          })}
        </ol>
        <p className="mt-6 max-w-3xl text-[0.9375rem] leading-6 text-ink-400">
          <strong className="font-medium text-paper-200">VeilPass does not provide network anonymity.</strong> Your IP address, request timing, browser fingerprint and later on-chain activity stay visible to whoever can already see them.
        </p>
      </div>
    </section>
  );
}
