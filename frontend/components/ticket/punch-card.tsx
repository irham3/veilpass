"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";

import { Mark, Paper } from "./paper";

export const ENROLLMENT_STEPS = [
  { label: "Connect your wallet", detail: "First prompt: share your address with VeilPass" },
  { label: "Check the wallet", detail: "VeilPass confirms the network and the balance" },
  { label: "Sign a message", detail: "Second prompt: not a transaction, moves no funds" },
  { label: "Save the credential", detail: "It is stored only in this browser" },
] as const;

/** The enrollment card. Each finished step gets punched: the card jolts and the cut-out disc falls to the floor. `active` is -1 before the start. */
export function PunchCard({ done, active = done }: { done: number; active?: number }) {
  const root = useRef<HTMLDivElement>(null);
  const before = useRef(done);
  useEffect(() => {
    const from = before.current;
    before.current = done;
    // No matchMedia (jsdom) counts as reduced motion.
    if (done <= from || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches !== false) return;
    // The wrapper has its own entrance, so the jolt moves the paper inside it.
    const card = root.current!.querySelector(".card")!;
    const floor = (card.closest("section, main") ?? card).getBoundingClientRect().bottom;
    const spots = [...card.querySelectorAll(".spot")].slice(from, done);
    spots.forEach((spot, i) => {
      const box = spot.getBoundingClientRect();
      const side = (from + i) % 2 ? 1 : -1;
      gsap.timeline({ delay: i * 0.28 })
        .fromTo(card, { y: 9, rotation: side * 0.5 }, { y: 0, rotation: 0, duration: 0.5, ease: "elastic.out(1.2, 0.45)" }, 0)
        .from(spot.querySelector(".mark"), { scale: 1.7, duration: 0.3, ease: "power3.out" }, 0)
        // The cut-out disc drops past the card to the floor of the section, then goes: the page can still grow under it.
        .set(spot.querySelector(".disc"), { autoAlpha: 1 }, 0)
        .to(spot.querySelector(".disc"), { y: floor - box.bottom + box.height * 0.16, duration: 0.95, ease: "bounce.out" }, 0)
        .to(spot.querySelector(".disc"), { x: side * 34, rotation: side * 200, scale: 0.52, duration: 0.95, ease: "power1.out" }, 0)
        .to(spot.querySelector(".disc"), { autoAlpha: 0, duration: 0.35, ease: "power1.in" }, 1.25);
    });
  }, [done]);
  useEffect(() => {
    const card = root.current!.querySelector(".card")!;
    return () => gsap.killTweensOf([card, ...card.querySelectorAll(".disc, .mark")]);
  }, []);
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
