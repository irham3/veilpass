"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";

import { prefersReducedMotion } from "@/components/motion/motion-helpers";
import { stellarNetwork } from "@/lib/stellar/network";

gsap.registerPlugin(ScrollTrigger);

const steps = [
  {
    kicker: "Before you click",
    title: `Connect Freighter on Stellar ${stellarNetwork.label}`,
    text: "Keep one account selected, check the required XLM balance on the enrollment page, then tick the disclosure box. The button stays disabled until you do.",
  },
  {
    kicker: "Freighter prompt 1",
    title: "Allow the wallet connection",
    text: "Freighter may ask VeilPass to read the active public address. Approve it. If you already allowed VeilPass, this prompt is skipped.",
  },
  {
    kicker: "Freighter prompt 2",
    title: "Sign one readable message",
    text: "Approve the enrollment message without switching accounts. It is an off-chain signature, not a transaction, and it cannot move your funds.",
  },
  {
    kicker: "Finish",
    title: "Wait for “Credential stored”",
    text: "Keep the tab open while VeilPass issues the credential and saves it locally. Then open App A or App B and log in.",
  },
] as const;

const ACTIVE = "is-on";

/** Enrollment as a timeline. GSAP scrubs the rail inside this section only and marks each step as it is reached. */
export function EnrollmentSteps() {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const items = gsap.utils.toArray<HTMLElement>("[data-step]");
    if (prefersReducedMotion()) {
      gsap.set("[data-rail-fill]", { scaleY: 1 });
      items.forEach((item) => item.classList.add(ACTIVE));
      return;
    }
    gsap.to("[data-rail-fill]", {
      scaleY: 1,
      ease: "none",
      scrollTrigger: { trigger: root.current, start: "top 65%", end: "bottom 65%", scrub: true },
    });
    items.forEach((item) => ScrollTrigger.create({ trigger: item, start: "top 65%", end: "max", toggleClass: ACTIVE }));
  }, { scope: root });

  return (
    <div ref={root} className="relative pl-14 sm:pl-16">
      <span aria-hidden="true" className="absolute inset-y-5 left-[1.1875rem] w-0.5 rounded-full bg-line-dark" />
      <span data-rail-fill aria-hidden="true" className="absolute inset-y-5 left-[1.1875rem] w-0.5 origin-top rounded-full bg-signal-400 [transform:scaleY(0)]" />
      <ol className="space-y-16 sm:space-y-18">
        {steps.map((step, index) => (
          <li key={step.title} data-step className="group relative">
            <span
              aria-hidden="true"
              className="absolute -left-14 top-0 grid size-10 place-items-center rounded-full border border-line-dark bg-ink-950 font-mono text-[0.8125rem] font-medium text-ink-400 transition-colors duration-300 ease-veil group-[.is-on]:border-signal-400 group-[.is-on]:bg-signal-400 group-[.is-on]:text-ink-950 sm:-left-16"
            >
              {String(index + 1).padStart(2, "0")}
            </span>
            <p className="pt-2.5 font-mono text-[0.8125rem] text-ink-400">{step.kicker}</p>
            <h3 className="mt-1.5 text-[1.375rem] font-medium leading-[1.875rem] text-paper-50">{step.title}</h3>
            <p className="mt-2.5 max-w-xl text-base leading-[1.625rem] text-paper-200">{step.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
