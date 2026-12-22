"use client";

import { useEffect, useRef, type ElementType, type HTMLAttributes } from "react";

import { CORAL, INK, INK9, MINT, MINT5, MINT7, PAPER, fibres, mark, rosette, security } from "./print";

export type Look = "mint" | "coral" | "paper" | "green" | "ink";

const LOOKS: Record<Look, { ground: string; tint: string; rose: string; ink: string; n: number; dark?: boolean }> = {
  mint: { ground: MINT, tint: "#aff0c9", rose: MINT7, ink: INK, n: 9 },
  coral: { ground: CORAL, tint: "#fc8872", rose: INK, ink: INK, n: 5 },
  paper: { ground: PAPER, tint: "#eeebe2", rose: MINT7, ink: INK, n: 14 },
  green: { ground: MINT5, tint: "#70c494", rose: INK, ink: INK, n: 11 },
  ink: { ground: INK9, tint: "#18201d", rose: MINT5, ink: MINT, n: 7, dark: true },
};

const U = 100;

function paint(box: HTMLElement, canvas: HTMLCanvasElement, look: Look, perforated: string, bite: number) {
  const w = box.offsetWidth;
  const h = box.offsetHeight;
  const x = w && h ? canvas.getContext("2d") : null;
  if (!x) return;
  const k = Math.min(2, window.devicePixelRatio || 1);
  const style = LOOKS[look];
  const W = w / U;
  const H = h / U;
  canvas.width = w * k;
  canvas.height = h * k;
  x.scale(k * U, k * U);
  security(x, W, H, [style.ground, style.tint], style.n);
  fibres(x, W, H, style.dark, W * H * 22);
  const b = box.getBoundingClientRect();
  const zoom = b.width / w || 1;
  box.querySelectorAll("[data-seal]").forEach((seal) => {
    const a = seal.getBoundingClientRect();
    const r = a.width / zoom / 2 / U;
    const cx = (a.left - b.left) / zoom / U + r;
    const cy = (a.top - b.top) / zoom / U + r;
    x.fillStyle = style.ground;
    x.beginPath();
    x.arc(cx, cy, r * 0.55, 0, 7);
    x.fill();
    rosette(x, cx, cy, r, style.n, style.rose, 0.008);
    mark(x, cx - r * 0.38, cy - r * 0.38, r * 0.76, style.ink, style.ground);
  });
  x.globalCompositeOperation = "destination-out";
  x.beginPath();
  const hole = (cx: number, cy: number, r: number) => {
    x.moveTo(cx + r, cy);
    x.arc(cx, cy, r, 0, 7);
  };
  for (const cx of [0, W]) for (const cy of [0, H]) hole(cx, cy, bite);
  for (const side of perforated.split(" ").filter(Boolean)) {
    const tall = side === "left" || side === "right";
    const along = tall ? H : W;
    const n = Math.max(0, Math.floor((along - bite * 2 - 0.12) / 0.17));
    const from = (along - (n - 1) * 0.17) / 2;
    for (let i = 0; i < n; i++) {
      const p = from + i * 0.17;
      if (tall) hole(side === "left" ? 0 : W, p, 0.048);
      else hole(p, side === "top" ? 0 : H, 0.048);
    }
  }
  x.fill();
  box.dataset.painted = "";
}

type PaperProps = HTMLAttributes<HTMLElement> & { look?: Look; perf?: string; bite?: number; as?: ElementType };

/** Printed ticket stock behind its children: security lines, bitten corners, punched edges on the sides named in `perf`. */
export function Paper({ look = "mint", perf = "", bite = 0.2, as: Tag = "div", className = "", children, ...rest }: PaperProps) {
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!box.current || !("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(() => {
      if (box.current && canvas.current) paint(box.current, canvas.current, look, perf, bite);
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, [look, perf, bite]);
  return (
    <Tag ref={box} className={`paper on-${look} ${className}`} {...rest}>
      <canvas ref={canvas} aria-hidden="true" />
      {children}
    </Tag>
  );
}

export function Mark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" aria-hidden="true">
      <path d="M6 8 29 22v20l3 5v11L6 40ZM58 8 35 22v20l-3 5v11l26-18Z" />
    </svg>
  );
}
