"use client";

import { useEffect, useRef, type ElementType, type HTMLAttributes } from "react";

import { paint } from "./paint";

export type Look = "mint" | "coral" | "paper" | "green" | "ink" | "deep";

type PaperProps = HTMLAttributes<HTMLElement> & { look?: Look; perf?: string; bite?: number; as?: ElementType };

/** Printed ticket stock behind its children: security lines, bitten corners, punched edges on the sides named in `perf`. */
export function Paper({ look = "mint", perf = "", bite = 0.2, as: Tag = "div", className = "", children, ...rest }: PaperProps) {
  const box = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!("ResizeObserver" in window)) return;
    const observer = new ResizeObserver(() => {
      paint(box.current!, canvas.current!, look, perf, bite);
    });
    observer.observe(box.current!);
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
