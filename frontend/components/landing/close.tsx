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

export function Close() {
  const root = useRef<HTMLElement>(null);
  const small = useSmall();
  useGSAP(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(".end-stub", { rotation: 0, x: 0 }, { rotation: 2.6, x: 10, transformOrigin: "0% 100%", ease: "power1.in", scrollTrigger: { trigger: ".end", start: "top 60%", end: "bottom bottom", scrub: 0.4 } });
  }, { scope: root });
  return (
    <section className="close on-dark" aria-labelledby="faq-title" ref={root}>
      <div className="faq" id="faq">
        <h2 id="faq-title">Questions reviewers ask first</h2>
        <dl>{landingFaqItems.map((item) => <div key={item.question}><dt>{item.question}</dt><dd>{item.answer}</dd></div>)}</dl>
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
