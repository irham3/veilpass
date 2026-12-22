"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Link from "next/link";
import { useRef } from "react";

import { Paper } from "@/components/ticket/paper";
import { useSmall } from "@/components/ticket/use-media";
import { feedbackFormUrl } from "@/lib/public-app-links";
import { landingFaqItems } from "@/lib/seo";

gsap.registerPlugin(ScrollTrigger, useGSAP);

// The perforated sides of the four coupons, two by two on wide screens and stacked on phones.
const GRID = ["right bottom", "left bottom", "right top", "left top"];
const STACK = ["bottom", "top bottom", "top bottom", "top"];

export function Close() {
  const root = useRef<HTMLElement>(null);
  const small = useSmall();
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Four loose coupons slide together into one sheet, the reverse of a tear.
    gsap.utils.toArray<HTMLElement>(".coupon").forEach((coupon, i) => {
      const right = !small && i % 2 === 1;
      gsap.from(coupon, { x: right ? 46 : small ? 0 : -46, y: 36 + 34 * Math.floor(i / 2), rotation: right ? 2.4 : small ? 1.2 : -2.4, ease: "none", scrollTrigger: { trigger: small ? coupon : ".sheet", start: "top 96%", end: small ? "top 66%" : "top 42%", scrub: 0.6 } });
    });
    gsap.from(".end", { y: 110, rotation: -2, transformOrigin: "0% 100%", ease: "none", scrollTrigger: { trigger: ".end", start: "top 100%", end: "top 62%", scrub: 0.6 } });
    gsap.fromTo(".end-stub", { rotation: 0, x: 0 }, { rotation: small ? 1.6 : 4.2, x: small ? 0 : 16, y: small ? 10 : 0, transformOrigin: "0% 100%", ease: "power1.in", scrollTrigger: { trigger: ".end", start: "center 72%", end: "bottom bottom", scrub: 0.5 } });
  }, { scope: root, dependencies: [small], revertOnUpdate: true });
  return (
    <section className="close on-dark" aria-labelledby="faq-title" ref={root}>
      <div className="faq" id="faq">
        <h2 id="faq-title" data-reveal="title">Questions reviewers ask first</h2>
        <ul className="sheet">
          {landingFaqItems.map((item, i) => (
            <Paper as="li" key={item.question} look="deep" className="coupon" perf={small ? STACK[i] : GRID[i]} bite={0.18}>
              <h3>{item.question}</h3>
              <p>{item.answer}</p>
            </Paper>
          ))}
        </ul>
      </div>
      <div className="end">
        <Paper look="coral" perf={small ? "bottom" : "right"} className="end-own" bite={0.26}>
          <h2>Check the rule without seeing the address</h2>
        </Paper>
        <Paper look="paper" perf={small ? "top" : "left"} className="end-stub" bite={0.26}>
          <p><b>5 min</b>Two live apps, three steps</p>
          <Link className="btn dark" href="/demo">Try the demo</Link>
          <a className="link" href={feedbackFormUrl} target="_blank" rel="noopener noreferrer">Tell us if it fits your app<span className="sr-only"> (opens in a new tab)</span></a>
        </Paper>
      </div>
    </section>
  );
}
