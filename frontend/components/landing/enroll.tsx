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
    ScrollTrigger.create({ trigger: ".punch", start: "top 55%", once: true, onEnter: () => setDone(ENROLLMENT_STEPS.length) });
  }, { scope: root });
  return (
    <section className="enroll on-dark" id="enroll" aria-labelledby="enroll-title" ref={root}>
      <div className="enroll-lead">
        <h2 id="enroll-title">Two prompts, once per browser</h2>
        <p>Varial asks to connect, then to sign one readable message. It is not a transaction and it cannot move your funds. After that this browser logs in without opening the wallet.</p>
        <a className="btn" href={enrollmentUrl}>Enroll this browser</a>
      </div>
      <PunchCard done={done} active={-1} />
    </section>
  );
}
