"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef } from "react";

import { prefersReducedMotion } from "@/components/motion/motion-helpers";

gsap.registerPlugin(ScrollTrigger);

/**
 * A word that gets covered by the same redaction bar as the hero document, once,
 * when the heading comes into view. The word stays in the text for screen readers.
 */
export function RedactedWord({ children }: { children: string }) {
  const root = useRef<HTMLSpanElement>(null);

  useGSAP(() => {
    const bar = root.current!.querySelector("[data-bar]");
    if (prefersReducedMotion()) {
      gsap.set(bar, { scaleX: 1 });
      return;
    }
    gsap.fromTo(bar, { scaleX: 0 }, {
      scaleX: 1,
      duration: 0.9,
      delay: 0.25,
      ease: "power3.inOut",
      scrollTrigger: { trigger: root.current, start: "top 75%", once: true },
    });
  }, { scope: root });

  return (
    <span ref={root} className="relative inline-block">
      {children}
      <span data-bar aria-hidden="true" className="absolute -inset-x-[0.06em] inset-y-[0.02em] origin-left scale-x-0 rounded-[0.06em] bg-paper-200" />
    </span>
  );
}
