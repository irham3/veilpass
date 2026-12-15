"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig, motion } from "motion/react";
import { useId, useRef, useState } from "react";

import { prefersReducedMotion, scrambleIn } from "@/components/motion/motion-helpers";
import { cn } from "@/lib/utils";

gsap.registerPlugin(ScrollTrigger);

type Mode = "wallet" | "veil";

const modes = [
  { id: "wallet", label: "Wallet login" },
  { id: "veil", label: "VeilPass login" },
] as const;

const scopedFields = [
  ["privateAppId", "vp_appA_72f1"],
  ["origin", "members.example.test"],
  ["expiresAt", "2026-10-25T09:00Z"],
] as const;

const footnotes: Record<Mode, string> = {
  wallet: "The same address shows up on every site you log in to, and anyone can read its history.",
  veil: "Scoped to members.example.test. App B gets a different ID. Proof inputs reach the verifier only in transit.",
};

const row = "grid min-h-13 grid-cols-[7.25rem_minmax(0,1fr)] items-center gap-4 border-b border-ink-950/8 font-mono text-sm sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:text-[0.9375rem]";
const key = "text-[0.8125rem] text-ink-600";

/**
 * The hero's paper document: what a host receives from each login. GSAP owns
 * the redaction bar and the reveal of the verdict, anime.js scrambles the
 * scoped values in, and Motion moves the toggle indicator.
 */
export function HostDocument() {
  const root = useRef<HTMLDivElement>(null);
  const userChose = useRef(false);
  const indicatorId = useId();
  const [mode, setMode] = useState<Mode>("wallet");
  const veil = mode === "veil";

  // The bar covers the address before the field leaves the payload.
  function redact() {
    gsap.to(root.current!.querySelector("[data-redact]"), {
      scaleX: 1,
      duration: prefersReducedMotion() ? 0 : 0.45,
      ease: "power3.inOut",
      overwrite: true,
      onComplete: () => setMode("veil"),
    });
  }

  useGSAP(() => {
    ScrollTrigger.create({
      trigger: root.current,
      start: "top 85%",
      once: true,
      onEnter: () => gsap.delayedCall(prefersReducedMotion() ? 0 : 0.9, () => {
        if (!userChose.current) redact();
      }),
    });
  }, { scope: root });

  useGSAP(() => {
    const reduce = prefersReducedMotion();
    gsap.timeline({ defaults: { duration: reduce ? 0 : 0.4, ease: "power3.out", overwrite: "auto" } })
      .to("[data-redact]", { scaleX: veil ? 1 : 0 })
      .to("[data-reveal]", { autoAlpha: veil ? 1 : 0 }, veil ? "+=0.15" : 0);
    if (veil && !reduce) {
      root.current!.querySelectorAll<HTMLElement>("[data-scramble]").forEach((element, index) => scrambleIn(element, index * 120));
    }
  }, { scope: root, dependencies: [veil] });

  function choose(next: Mode) {
    userChose.current = true;
    if (next === "veil") redact();
    else setMode("wallet");
  }

  return (
    <MotionConfig reducedMotion="user">
      <div ref={root} className="grid w-full gap-4">
        <div role="group" aria-label="Login type" className="grid grid-cols-2 rounded-xl border border-paper-50/8 bg-ink-900 p-1">
          {modes.map((option) => (
            <motion.button
              key={option.id}
              type="button"
              aria-pressed={mode === option.id}
              whileTap={{ scale: 0.97 }}
              onClick={() => choose(option.id)}
              className="relative min-h-10 rounded-lg text-sm font-medium text-paper-200 transition-colors duration-150 ease-veil aria-pressed:text-paper-50"
            >
              {mode === option.id && (
                <motion.span
                  layoutId={indicatorId}
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className="absolute inset-0 rounded-lg bg-ink-800 shadow-[inset_0_1px_0_rgb(245_242_233/0.06)]"
                />
              )}
              <span className="relative">{option.label}</span>
            </motion.button>
          ))}
        </div>

        <article
          data-testid="hero-payload"
          aria-label={`Payload received by the host after a ${veil ? "VeilPass" : "wallet"} login`}
          className="rounded-[1.125rem] bg-paper-50 px-5 pb-6 pt-2 text-ink-950 shadow-[inset_0_1px_0_rgb(255_255_255/0.6),0_40px_90px_-30px_rgb(0_0_0/0.7)] sm:px-7"
        >
          <header className="flex items-baseline justify-between gap-4 border-b border-line-light pb-4 pt-5">
            <p className="text-[0.9375rem] font-medium">Received by host</p>
            <span className="truncate font-mono text-[0.8125rem] text-ink-600">members.example.test</span>
          </header>
          <ul>
            <li className={row}>
              <span className={key}>{veil ? "wallet address" : "walletAddress"}</span>
              <span className="flex items-center gap-3">
                <span className="relative inline-block min-w-24">
                  {veil ? <span aria-hidden="true">&nbsp;</span> : "GBRP…6K2P"}
                  <span data-redact aria-hidden="true" className="absolute -inset-x-1.5 -inset-y-1 origin-left rounded-[3px] bg-ink-950 [transform:scaleX(0)]" />
                </span>
                <span data-reveal aria-hidden={!veil} className="invisible font-mono text-xs text-ink-600 opacity-0">not sent</span>
              </span>
            </li>
            {scopedFields.map(([name, value]) => (
              <li key={name} className={row}>
                <span className={key}>{name}</span>
                {veil ? <span key="on" data-scramble className="truncate">{value}</span> : <span key="off" className="text-ink-600">—</span>}
              </li>
            ))}
            <li className={row}>
              <span className={key}>eligible</span>
              <span className="flex items-center gap-3">
                true
                <span data-reveal aria-hidden={!veil} className="invisible inline-flex h-6.5 items-center rounded-md bg-signal-400 px-2.5 font-mono text-xs font-medium text-ink-950 opacity-0 shadow-[inset_0_0_0_1px_rgb(57_125_85/0.35)]">
                  verdict only
                </span>
              </span>
            </li>
          </ul>
          <p className="mt-4.5 flex items-start gap-2.5 text-[0.8125rem] leading-5 text-ink-600">
            <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full transition-colors duration-300 ease-veil", veil ? "bg-signal-700" : "bg-alert-400")} />
            {footnotes[mode]}
          </p>
        </article>
      </div>
    </MotionConfig>
  );
}
