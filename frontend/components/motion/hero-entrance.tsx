"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { SplitText } from "gsap/SplitText";
import { type ReactNode, useRef } from "react";

import { prefersReducedMotion } from "./motion-helpers";

gsap.registerPlugin(SplitText);

/**
 * Plays the hero in once on load: the headline rises line by line out of a mask,
 * then the supporting items follow. Reduced motion leaves everything in place.
 */
export function HeroEntrance({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    if (prefersReducedMotion()) return;
    const title = root.current!.querySelector<HTMLElement>("[data-enter-title]");
    const items = root.current!.querySelectorAll<HTMLElement>("[data-enter-item]");
    const timeline = gsap.timeline({ defaults: { ease: "power4.out" } });

    if (title) {
      const split = SplitText.create(title, { type: "lines", mask: "lines" });
      timeline.from(split.lines, { yPercent: 110, duration: 1.05, stagger: 0.09 }, 0);
      // Back to plain text once it has landed, so a resize reflows the heading normally.
      timeline.call(() => split.revert(), undefined, ">");
    }
    timeline.from(items, { y: 14, autoAlpha: 0, duration: 0.8, stagger: 0.07 }, 0.3);
  }, { scope: root });

  return <div ref={root} className={className}>{children}</div>;
}
