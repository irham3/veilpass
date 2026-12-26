"use client";

import { useGSAP } from "@gsap/react";
import { ArrowRightIcon } from "@phosphor-icons/react/ArrowRight";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState, type ReactNode } from "react";

import { Mark, Paper } from "./paper";
import { APP_NAMES, APP_SAMPLES, SAMPLE_WALLET, type AppKey } from "./sample";
import { OWN } from "./ticket";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const APPS = ["a", "b"] as const satisfies readonly AppKey[];
type ShownApp = (typeof APPS)[number];

const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const PRINT = { ease: "steps(14)", duration: 0.7 };

function Say({ step, title, children }: { step: number; title: string; children: ReactNode }) {
  return (
    <div className="how-say">
      <span className="how-n" aria-hidden="true">{step}</span>
      <h3>{title}</h3>
      <p>{children}</p>
    </div>
  );
}

function AppTicket({ app, visits }: { app: ShownApp; visits: number }) {
  return (
    <div className="how-out" data-app={APP_NAMES[app]}>
      <Paper look={OWN[app]} perf="left" bite={0.14} className={`how-ticket how-ticket-${app}`}>
        <p>{APP_NAMES[app]} gets</p>
        <b>{APP_SAMPLES[app].id}</b>
        <dl>
          <div><dt>Qualifies</dt><dd>Yes</dd></div>
          <div><dt>Wallet address</dt><dd>Not included</dd></div>
        </dl>
        <p className="how-visit" aria-live="polite">{visits > 1 ? `Visit ${visits}, same ID` : "First visit"}</p>
      </Paper>
    </div>
  );
}

/** The whole flow in three steps: VeilPass checks the wallet, the browser keeps a pass, each app gets its own ticket. The green ground is the apps' side. */
export function Journey() {
  const root = useRef<HTMLDivElement>(null);
  const [visits, setVisits] = useState<Record<ShownApp, number>>({ a: 1, b: 1 });

  useGSAP(() => {
    if (prefersStill()) return;
    // Text and controls are readable from the start. Only the papers move, in the order of the steps.
    gsap.timeline({ defaults: { ease: "power3.out", duration: 0.6 }, scrollTrigger: { trigger: root.current, start: "top 62%", once: true } })
      .from(".how-wallet", { y: -46 })
      .from(".how-answer b", { scale: 1.6, autoAlpha: 0, duration: 0.3 }, "-=0.1")
      .from(".how-pass", { xPercent: -112, ...PRINT }, "+=0.1")
      .from(".how-ticket", { xPercent: -101, ...PRINT, stagger: 0.5 }, "+=0.1");
  }, { scope: root });

  function login(app: ShownApp) {
    setVisits((now) => ({ ...now, [app]: now[app] + 1 }));
    if (!prefersStill()) gsap.fromTo(root.current!.querySelector(`.how-ticket-${app}`), { xPercent: -101 }, { xPercent: 0, ...PRINT, overwrite: true });
  }

  return (
    <div className="how" ref={root}>
      <ol>
        <li>
          <Say step={1} title="VeilPass checks your wallet">It sees your address once and confirms you hold at least 1&nbsp;XLM.</Say>
          <div className="how-check">
            <Paper look="ink" perf="bottom" bite={0.14} className="how-wallet"><span>Your wallet</span><b>{SAMPLE_WALLET}</b></Paper>
            <div className="how-machine">
              <span className="how-brand"><Mark />VeilPass</span>
              <p className="how-answer"><span>At least 1&nbsp;XLM?</span><b>Yes</b></p>
            </div>
          </div>
          <ArrowRightIcon className="how-arrow" weight="bold" aria-hidden="true" />
        </li>
        <li>
          <Say step={2} title="Your browser keeps a pass">Good for 30 days. Logging in does not open the wallet again.</Say>
          <div className="how-browser">
            <div className="how-bar" aria-hidden="true"><i /><i /><i /><span>Your browser</span></div>
            <div className="how-page">
              <Paper look="paper" bite={0.12} className="how-pass"><span className="how-brand"><Mark />VeilPass pass</span><span>Wallet qualifies</span></Paper>
              <div className="how-login" role="group" aria-label="Try a login">
                {APPS.map((app) => <button key={app} type="button" className={`btn how-login-${app}`} onClick={() => login(app)}>Log in to {APP_NAMES[app]}</button>)}
              </div>
            </div>
          </div>
          <ArrowRightIcon className="how-arrow" weight="bold" aria-hidden="true" />
        </li>
        <li className="how-apps on-green">
          <Say step={3} title="Each app gets its own ticket">Same wallet, different IDs. The IDs alone do not link the two.</Say>
          <div className="how-tickets">
            {APPS.map((app) => <AppTicket key={app} app={app} visits={visits[app]} />)}
          </div>
        </li>
      </ol>
    </div>
  );
}
