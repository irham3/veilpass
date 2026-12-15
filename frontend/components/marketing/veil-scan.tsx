"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type ReactNode, useRef } from "react";

gsap.registerPlugin(ScrollTrigger);

/**
 * The comparison's one scroll moment. A mint scan line runs down the VeilPass
 * column with the scroll, and each answer resolves as the line reaches its row.
 * Only on wide screens with motion allowed; otherwise the table is static.
 */
export function VeilScan({ children }: { children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);

  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add("(min-width: 640px) and (prefers-reduced-motion: no-preference)", () => {
      const cells = gsap.utils.toArray<HTMLElement>("[data-veil-cell]");
      const column = root.current!.querySelector<HTMLElement>("[data-veil-column]");
      const line = root.current!.querySelector<HTMLElement>("[data-veil-line]");
      if (!column || !line || cells.length === 0) return;

      // Place the line over the VeilPass column; the column's box is set by the table layout.
      const place = () => {
        const box = column.getBoundingClientRect();
        const frame = root.current!.getBoundingClientRect();
        gsap.set(line, { left: box.left - frame.left, width: box.width });
      };
      place();

      const timeline = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: root.current, start: "top 72%", end: "bottom 52%", scrub: 0.6, onRefresh: place },
      });
      timeline.fromTo(line, { top: 0, autoAlpha: 1 }, { top: "100%", duration: cells.length }, 0);
      cells.forEach((cell, index) => {
        timeline.fromTo(cell, { clipPath: "inset(0 100% 0 0)", autoAlpha: 0.2 }, { clipPath: "inset(0 0% 0 0)", autoAlpha: 1, duration: 0.6 }, index + 0.25);
      });
      timeline.to(line, { autoAlpha: 0, duration: 0.3 }, cells.length - 0.3);
    });
    return () => media.revert();
  }, { scope: root });

  return (
    <div ref={root} className="relative">
      {children}
      <span data-veil-line aria-hidden="true" className="pointer-events-none invisible absolute h-px bg-signal-400 shadow-[0_0_0_0.5px_rgb(185_245_208/0.4)]" />
    </div>
  );
}
