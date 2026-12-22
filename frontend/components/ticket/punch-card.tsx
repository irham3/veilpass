"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";

import { Mark, Paper } from "./paper";

export const ENROLLMENT_STEPS = [
  { label: "Connect Varial", detail: "First prompt: share your address with VeilPass" },
  { label: "Check the wallet", detail: "VeilPass confirms the network and the balance" },
  { label: "Sign a message", detail: "Second prompt: not a transaction, moves no funds" },
  { label: "Save the credential", detail: "It is stored only in this browser" },
] as const;

/** The enrollment card. Each finished step gets punched, and the little disc falls out. `active` is -1 before the start. */
export function PunchCard({ done, active = done }: { done: number; active?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(done);
  useEffect(() => {
    const from = before.current;
    before.current = done;
    // No matchMedia (jsdom) counts as reduced motion.
    if (done <= from || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches !== false) return;
    const discs = [...root.current!.querySelectorAll(".disc")].slice(from, done);
    const timeline = gsap.timeline();
    discs.forEach((disc, i) => timeline.fromTo(disc, { autoAlpha: 1, y: 0, x: 0, rotation: 0 }, { y: 190, x: i % 2 ? 40 : -30, rotation: 160, autoAlpha: 0, duration: 0.75, ease: "power2.in" }, i * 0.28));
    return () => {
      timeline.kill();
      gsap.set(discs, { autoAlpha: 0 });
    };
  }, [done]);
  return (
    <div className="punch" ref={root}>
      <Paper look="coral" className="card" bite={0.24}>
        <p className="card-top"><span className="t-brand"><Mark />VeilPass</span><span>Good for 30 days</span></p>
        <p className="card-name">Enrollment card</p>
        <ol>
          {ENROLLMENT_STEPS.map((step, i) => (
            <li key={step.label} aria-current={i === active && i >= done ? "step" : undefined} className={i < done ? "out" : ""}>
              <span className="spot">{i < done ? <Mark /> : i + 1}<i className="disc" aria-hidden="true" /></span>
              <strong>{step.label}{i < done ? <span className="sr-only"> done</span> : null}</strong>
              <small>{step.detail}</small>
            </li>
          ))}
        </ol>
      </Paper>
    </div>
  );
}
