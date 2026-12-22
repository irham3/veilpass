"use client";

import { useGSAP } from "@gsap/react";
import { ArrowRightIcon } from "@phosphor-icons/react/ArrowRight";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useRef } from "react";

import { defaultGateId } from "@/lib/gate";
import { publicAppLinks } from "@/lib/public-app-links";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const response = [
  ["ok", "true"],
  ["eligible", "true"],
  ["privateAppId", '"vp_appA_72f1"'],
  ["gateId", `"${defaultGateId}"`],
  ["epoch", "1"],
  ["origin", '"https://app.example"'],
  ["expiresAt", '"2026-10-25T09:00:00.000Z"'],
] as const;

const reading = [
  ["quickstart", "Quickstart", "Two routes and a button"],
  ["host-starter", "Host starter", "A small server you can run now"],
  ["threat-model", "Threat model", "Replay, wrong origin, revoked policy"],
] as const;

export function Build() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.from(".receipt", { yPercent: -28, clipPath: "inset(28% 0 0 0)", ease: "none", scrollTrigger: { trigger: ".code", start: "top 85%", end: "top 48%", scrub: 0.4 } });
  }, { scope: root });
  return (
    <section className="build on-green" id="build" aria-labelledby="build-title" ref={root}>
      <div className="build-say">
        <h2 id="build-title">Add the login with one call</h2>
        <p>Open the login from your button. Your server checks the proof and starts its own session.</p>
        <ul>
          {reading.map(([slug, title, text]) => (
            <li key={slug}><Link href={`/docs/${slug}`}><b>{title}</b><span>{text}</span><ArrowRightIcon weight="bold" aria-hidden="true" /></Link></li>
          ))}
        </ul>
        <p className="fine">Your verify route receives the proof and public inputs in transit: never log them. The Mainnet release is a beta and has not had a formal security audit.</p>
      </div>
      <div className="code">
        <pre tabIndex={0} aria-label="Login call">
          <code>
            <span className="k">const</span> veilpass = <span className="k">new</span>{` VeilPass({\n  loginOrigin: `}<span className="s">&quot;{publicAppLinks.login}&quot;</span>{`,\n});\n\n`}
            <span className="k">const</span> result = <span className="k">await</span>{` veilpass.login({\n  gateId: `}<span className="s">&quot;{defaultGateId}&quot;</span>{`,\n});`}
          </code>
        </pre>
        <div className="receipt" data-testid="success-response">
          <p>Everything your app receives</p>
          <dl>
            {response.map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
            <div className="not"><dt>walletAddress</dt><dd>not in the response</dd></div>
          </dl>
        </div>
      </div>
    </section>
  );
}
