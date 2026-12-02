import { animate, scrambleText } from "animejs";

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** anime.js owns text scrambles. The element already holds its final text, so it scrambles into itself. */
// Writes innerHTML: only call on elements holding static, trusted text.
export function scrambleIn(element: HTMLElement, delay = 0) {
  animate(element, { innerHTML: scrambleText({ chars: "a-z0-9" }), delay });
}
