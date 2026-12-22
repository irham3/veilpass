"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger, useGSAP);

/** The header takes the colour of the section passing under it. Sections name theirs with an `on-*` class. */
export function HeaderTone() {
  useGSAP(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!header) return;
    gsap.utils.toArray<HTMLElement>("main > section[class*=on-]").forEach((section) => {
      const tone = /on-(\w+)/.exec(section.className)?.[1];
      ScrollTrigger.create({
        trigger: section,
        start: () => `top ${header.offsetHeight / 2}px`,
        end: () => `bottom ${header.offsetHeight / 2}px`,
        onToggle: ({ isActive }) => { if (isActive) header.dataset.over = tone; },
      });
    });
    return () => { delete header.dataset.over; };
  });
  return null;
}
