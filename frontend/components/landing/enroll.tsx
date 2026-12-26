"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useRef, useState } from "react";

import { ENROLLMENT_STEPS, PunchCard } from "@/components/ticket/punch-card";
import { enrollmentUrl } from "@/lib/public-app-links";

gsap.registerPlugin(ScrollTrigger, useGSAP);

export function Enroll() {
  const [done, setDone] = useState(0);
  const root = useRef<HTMLElement>(null);
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDone(ENROLLMENT_STEPS.length);
      return;
    }
    gsap.from(".punch", { xPercent: 14, rotation: 7, ease: "none", scrollTrigger: { trigger: root.current, start: "top 85%", end: "top 25%", scrub: 0.6 } });
    const punching = gsap.timeline({ scrollTrigger: { trigger: ".punch", start: "center 72%", once: true } });
    ENROLLMENT_STEPS.forEach((step, i) => punching.call(setDone, [i + 1], 0.15 + i * 0.42));
  }, { scope: root });
  return (
    <section className="enroll on-dark" id="enroll" aria-labelledby="enroll-title" ref={root}>
      <div className="enroll-lead">
        <h2 id="enroll-title" data-reveal="title">Two prompts, once per browser</h2>
        <p data-reveal="feed">Your wallet asks to connect, then to sign one readable message. It is not a transaction and it cannot move your funds. After that this browser logs in without opening the wallet.</p>
        <a className="btn" data-reveal="feed" href={enrollmentUrl}>Enroll this browser</a>
      </div>
      <PunchCard done={done} active={-1} />
    </section>
  );
}
