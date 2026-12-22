"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";

import { Mark, Paper, type Look } from "./paper";
import { APP_NAMES, APP_SAMPLES, SAMPLE_WALLET, type AppKey } from "./sample";

export const OWN: Record<AppKey, Look> = { a: "mint", b: "coral", c: "paper" };
const STUB: Record<AppKey, Look> = { a: "ink", b: "paper", c: "green" };

type TicketProps = { app?: AppKey; id?: string; host?: string; torn?: boolean; blank?: boolean; className?: string };

/** A whole ticket in the page. `torn` takes the wallet stub away; `blank` is a ticket nobody has filled in yet. */
export function Ticket({ app = "a", id, host, torn = false, blank = false, className = "" }: TicketProps) {
  const root = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useEffect(() => {
    const stub = root.current!.querySelector(".t-stub");
    const d = first.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? 0 : 1;
    first.current = false;
    const tween = gsap.to(stub, torn
      ? { rotation: 7, xPercent: 16, yPercent: 10, opacity: 0, duration: 0.8 * d, ease: "power2.in" }
      : { rotation: 0, xPercent: 0, yPercent: 0, opacity: 1, duration: 0.5 * d, ease: "power2.out" });
    return () => { tween.kill(); };
  }, [torn]);
  const shownId = id ?? APP_SAMPLES[app].id;
  const label = blank
    ? "An empty ticket"
    : `Ticket for ${APP_NAMES[app]}: eligible, ID ${shownId}. ${torn ? "The wallet stub is torn off." : `The stub shows the wallet ${SAMPLE_WALLET}.`}`;
  return (
    <div className={`ticket ${className}`} ref={root} role="img" aria-label={label}>
      <Paper look={OWN[app]} perf="right" className="t-own">
        <span className="t-brand"><Mark />VeilPass</span>
        <span className="t-word fresh" key={String(blank)}>{blank ? "Not yet" : "Eligible"}</span>
        <span className="t-id">{blank ? "No ID yet" : shownId}</span>
        <span className="t-host">Only good at {host ?? APP_SAMPLES[app].host}</span>
        <i data-seal="" />
      </Paper>
      {blank ? null : <p className="t-gap" aria-hidden="true">No address in here</p>}
      <Paper look={STUB[app]} perf="left" className="t-stub"><span>Wallet</span><b>GBRP<br />6K2P</b><span>Stays with you</span></Paper>
    </div>
  );
}
