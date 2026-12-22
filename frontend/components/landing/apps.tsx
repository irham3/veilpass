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
      <i className="seal" data-seal="" aria-hidden="true" />
      <span>{APP_NAMES[app]} knows you as</span>
      <b className="id">{APP_SAMPLES[app].id}</b>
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
    const timeline = gsap.timeline({ defaults: { ease: "none", duration: 1 }, scrollTrigger: { trigger: ".pair", start: "top 78%", end: "center 46%", scrub: 0.6 } });
    // Whole strip first: these offsets close the gaps and undo the resting tilt set in the stylesheet.
    const axis = small ? "y" : "x";
    const gap = parseFloat(getComputedStyle(root.current!.querySelector(".pair")!).columnGap) || 0;
    timeline
      .from(".pair-a", { [axis]: gap, rotation: small ? 0 : 2.4 }, 0)
      .from(".pair-b", { [axis]: -gap, rotation: small ? 0 : -2.4 }, 0)
      .from(".pair-wallet", { scale: 0.94 }, 0)
      // Each app prints its own ID as its half comes away.
      .from(".pair b.id", { clipPath: "inset(-10% 100% -10% 0%)", ease: "steps(12)", duration: 0.55, stagger: 0.2 }, 0.2);
  }, { scope: root, dependencies: [small], revertOnUpdate: true });
  return (
    <section className="apps on-light" id="apps" aria-labelledby="apps-title" ref={root}>
      <h2 id="apps-title" data-reveal="title">A different ticket for every app</h2>
      <p data-reveal="feed">Each app gets its own ID for the same wallet, and the IDs alone do not link the two.</p>
      <div className="pair">
        <Known app="a" perf={small ? "bottom" : "right"} />
        <Paper look="ink" perf={small ? "top bottom" : "left right"} className="pair-wallet"><span>Your wallet</span><b>GBRP 6K2P</b><span>Neither app gets this</span></Paper>
        <Known app="b" perf={small ? "top" : "left"} />
      </div>
    </section>
  );
}
