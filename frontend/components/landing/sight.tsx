"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useRef } from "react";

import { Paper } from "@/components/ticket/paper";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const parties = ["Your app", "VeilPass login", "Issuer"];
// Facts from the privacy model: only the issuer sees the address, and only at enrollment.
const facts = [
  ["Wallet address", false, false, true],
  ["Wallet balance", false, false, true],
  ["Private app ID", true, false, false],
  ["Proof and public inputs", true, false, false],
  ["App origin and gate", true, true, false],
  ["IP address and timing", true, true, true],
  ["Credential secret", false, false, false],
] as const;

export function Sight() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(".hole", { scale: 0, duration: 0.3, stagger: 0.07, ease: "back.out(2)", scrollTrigger: { trigger: root.current, start: "top 65%", once: true } });
  }, { scope: root });
  return (
    <section className="sight on-light" id="boundary" aria-labelledby="sight-title" ref={root}>
      <Paper look="mint" className="chart" bite={0.3}>
        <div className="chart-head"><h2 id="sight-title">Who sees what</h2><p>A punched hole means they see it. Only the issuer sees the address, and only at enrollment.</p></div>
        <table>
          <thead><tr><td />{parties.map((party) => <th key={party} scope="col">{party}</th>)}</tr></thead>
          <tbody>
            {facts.map(([name, ...sees]) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                {sees.map((seen, i) => <td key={parties[i]}><span className={seen ? "hole" : "none"} /><span className="sr-only">{seen ? "Sees it" : "Does not see it"}</span></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </Paper>
      <div className="notes">
        <p><strong>One operator runs both the issuer and the login.</strong> It could match a wallet to its login times and app origins.</p>
        <p><strong>VeilPass does not provide network anonymity.</strong> IP address, browser fingerprint and later on-chain activity stay visible. <Link href="/docs/privacy">Read the privacy model</Link></p>
      </div>
    </section>
  );
}
