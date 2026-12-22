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

const call = [
  <><span className="k">const</span> veilpass = <span className="k">new</span> VeilPass({"{"}</>,
  <>{"  "}loginOrigin: <span className="s">&quot;{publicAppLinks.login}&quot;</span>,</>,
  <>{"}"});</>,
  null,
  <><span className="k">const</span> result = <span className="k">await</span> veilpass.login({"{"}</>,
  <>{"  "}gateId: <span className="s">&quot;{defaultGateId}&quot;</span>,</>,
  <>{"}"});</>,
];

export function Build() {
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
const lines = response.length + 2;
    gsap.timeline({ scrollTrigger: { trigger: ".code", start: "top 68%", once: true } })
      .from(".code-line", { clipPath: "inset(0% 100% 0% 0%)", duration: 0.32, stagger: 0.09, ease: "steps(14)" })
      // The answer feeds out one printed row at a time.
      .fromTo(".receipt", { yPercent: -100, clipPath: "inset(100% 0% 0% 0%)" }, { yPercent: 0, clipPath: "inset(0% 0% 0% 0%)", duration: 1.3, ease: `steps(${lines})` }, ">-0.1")
      .from(".receipt .not", { x: 14, duration: 0.5, ease: "elastic.out(1.1, 0.4)" });
  }, { scope: root });
  return (
    <section className="build on-green" id="build" aria-labelledby="build-title" ref={root}>
      <div className="build-say">
        <h2 id="build-title" data-reveal="title">Add the login with one call</h2>
        <p data-reveal="feed">Open the login from your button. Your server checks the proof and starts its own session.</p>
        <ul>
          {reading.map(([slug, title, text]) => (
            <li key={slug} data-reveal="feed"><Link href={`/docs/${slug}`}><b>{title}</b><span>{text}</span><ArrowRightIcon weight="bold" aria-hidden="true" /></Link></li>
          ))}
        </ul>
        <p className="fine" data-reveal="feed">Your verify route receives the proof and public inputs in transit: never log them. The Mainnet release is a beta and has not had a formal security audit.</p>
      </div>
      <div className="code">
        <pre tabIndex={0} aria-label="Login call">
          <code>
            {call.map((line, i) => <span key={i} className="code-line">{line}{"\n"}</span>)}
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
