"use client";

import { useGSAP } from "@gsap/react";
import { animate, stagger, svg } from "animejs";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";

import { prefersReducedMotion, scrambleIn } from "@/components/motion/motion-helpers";

gsap.registerPlugin(ScrollTrigger);

const apps = [
  { name: "App A", origin: "members.example.test", id: "vp_appA_72f1", position: "sm:top-[24%]" },
  { name: "App B", origin: "tickets.example.test", id: "vp_appB_19c4", position: "sm:top-[76%]" },
] as const;

const node = "rounded-[0.875rem] border border-paper-50/8 bg-ink-950 px-4 py-3.5 sm:absolute sm:-translate-y-1/2";

/** One wallet, two origins, two IDs. GSAP decides when it plays; anime.js draws the wires and scrambles the IDs. */
export function TwoAppDiagram() {
  const root = useRef<HTMLElement>(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const scope = root.current!;
    const wires = svg.createDrawable(scope.querySelectorAll("[data-wire]"));
    animate(wires, { draw: "0 0", duration: 0 });
    ScrollTrigger.create({
      trigger: scope,
      start: "top 75%",
      once: true,
      onEnter: () => {
        animate(wires, { draw: ["0 0", "0 1"], duration: 900, delay: stagger(220), ease: "inOutQuad" });
        scope.querySelectorAll<HTMLElement>("[data-scramble]").forEach((element, index) => scrambleIn(element, 700 + index * 220));
      },
    });
  }, { scope: root });

  return (
    <figure
      ref={root}
      aria-label="One wallet produces a different private ID for App A and App B"
      className="relative m-0 grid gap-3 rounded-[1.125rem] border border-paper-50/8 bg-ink-900 p-5 sm:block sm:aspect-[14/10] sm:p-0"
    >
      <svg viewBox="0 0 700 500" preserveAspectRatio="none" aria-hidden="true" className="absolute inset-0 hidden size-full sm:block">
        <line x1="329" y1="60" x2="329" y2="460" className="stroke-paper-50/14 [stroke-dasharray:4_6]" vectorEffect="non-scaling-stroke" />
        <path data-wire d="M217 250 C 280 250, 300 250, 329 250" className="fill-none stroke-paper-200/45 stroke-[1.5]" vectorEffect="non-scaling-stroke" />
        <path data-wire d="M329 250 C 360 250, 360 120, 399 120" className="fill-none stroke-signal-400 stroke-[1.5]" vectorEffect="non-scaling-stroke" />
        <path data-wire d="M329 250 C 360 250, 360 380, 399 380" className="fill-none stroke-signal-400 stroke-[1.5]" vectorEffect="non-scaling-stroke" />
      </svg>
      <span aria-hidden="true" className="absolute left-[47%] top-[7%] hidden -translate-x-1/2 bg-ink-900 px-1.5 font-mono text-xs text-ink-400 sm:block">
        VeilPass
      </span>
      <div className={`${node} sm:left-[5%] sm:top-1/2 sm:w-[26%]`}>
        <p className="text-sm font-medium text-paper-50">Your wallet</p>
        <p className="mt-1 font-mono text-xs text-ink-400">GBRP…6K2P</p>
      </div>
      {apps.map((app) => (
        <div key={app.name} className={`${node} sm:right-[5%] sm:w-[38%] ${app.position}`}>
          <p className="text-sm font-medium text-paper-50">{app.name}</p>
          <p className="mt-1 truncate font-mono text-xs text-ink-400">{app.origin}</p>
          <p data-scramble className="mt-2.5 font-mono text-sm font-medium text-signal-400">{app.id}</p>
        </div>
      ))}
    </figure>
  );
}
