"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";

import { Paper } from "@/components/ticket/paper";
import { APP_NAMES, APP_SAMPLES, type AppKey } from "@/components/ticket/sample";
import { OWN } from "@/components/ticket/ticket";
import { useSmall } from "@/components/ticket/use-media";

gsap.registerPlugin(ScrollTrigger, useGSAP);

function Known({ app, perf }: { app: AppKey; perf: string }) {
  return (
    <Paper look={OWN[app]} perf={perf} className={`pair-${app}`}>
      <span>{APP_NAMES[app]} knows you as</span>
      <b>{APP_SAMPLES[app].id}</b>
      <span>every time you come back</span>
    </Paper>
  );
}

/** One wallet stub between two tickets. Scrolling tears the tickets away; the stub stays. */
export function Apps() {
  const root = useRef<HTMLElement>(null);
  const small = useSmall();
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timeline = gsap.timeline({ defaults: { ease: "none", duration: 1 }, scrollTrigger: { trigger: ".pair", start: "top 78%", end: "top 26%", scrub: 0.5 } });
    const axis = small ? "y" : "x";
    const offset = small ? 18 : 26;
    timeline.from(".pair-a", { [axis]: offset, rotation: 0 }, 0).from(".pair-b", { [axis]: -offset, rotation: 0 }, 0);
  }, { scope: root, dependencies: [small], revertOnUpdate: true });
  return (
    <section className="apps on-light" id="apps" aria-labelledby="apps-title" ref={root}>
      <h2 id="apps-title">A different ticket for every app</h2>
      <p>Each app gets its own ID for the same wallet, and the IDs alone do not link the two.</p>
      <div className="pair">
        <Known app="a" perf={small ? "bottom" : "right"} />
        <Paper look="ink" perf={small ? "top bottom" : "left right"} className="pair-wallet"><span>Your wallet</span><b>GBRP 6K2P</b><span>Neither app gets this</span></Paper>
        <Known app="b" perf={small ? "top" : "left"} />
      </div>
    </section>
  );
}
