"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { SplitText } from "gsap/SplitText";

gsap.registerPlugin(ScrollTrigger, SplitText, useGSAP);

/**
 * Text that comes out of a slot, the way a machine feeds a ticket, once it scrolls into view.
 * `data-reveal="title"` goes line by line, `data-reveal="feed"` moves as one block.
 * Nothing fades, so text is never shown below its final contrast.
 */
export function Reveals() {
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const splits = gsap.utils.toArray<HTMLElement>("[data-reveal=title]").map((title) => SplitText.create(title, {
      type: "lines",
      mask: "lines",
      linesClass: "line",
      autoSplit: true,
      onSplit: (split) => gsap.from(split.lines, {
        yPercent: 115,
        rotation: 2.5,
        transformOrigin: "0% 100%",
        duration: 0.95,
        ease: "power4.out",
        stagger: 0.1,
        scrollTrigger: { trigger: title, start: "top 86%", once: true },
        onComplete: () => split.revert(),
      }),
    }));
    gsap.set("[data-reveal=feed]", { y: 34, clipPath: "inset(0% 0% 100% 0%)" });
    ScrollTrigger.batch("[data-reveal=feed]", {
      start: "top 92%",
      once: true,
      onEnter: (blocks) => gsap.to(blocks, { y: 0, clipPath: "inset(0% 0% -12% 0%)", duration: 0.8, ease: "power3.out", stagger: 0.09, clearProps: "clipPath,transform" }),
    });
    return () => splits.forEach((split) => split.revert());
  });
  return null;
}
