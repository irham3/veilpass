"use client";

import { Paper, type Look } from "@/components/ticket/paper";
import { useSmall } from "@/components/ticket/use-media";

export type Step = { title: string; text: string; action: { label: string; href: string } };

const looks: Look[] = ["paper", "mint", "coral"];

/** Three joined coupons, one per live step. */
export function Coupons({ steps }: { steps: readonly Step[] }) {
  const sides = useSmall() ? ["bottom", "top bottom", "top"] : ["right", "left right", "left"];
  return (
    <ol className="strip">
      {steps.map((step, index) => (
        <Paper as="li" key={step.title} look={looks[index]} perf={sides[index]}>
          <b className="num" aria-hidden="true">{index + 1}</b>
          <h2>{step.title}</h2>
          <p>{step.text}</p>
          <a className="btn dark" href={step.action.href}>{step.action.label}</a>
        </Paper>
      ))}
    </ol>
  );
}
