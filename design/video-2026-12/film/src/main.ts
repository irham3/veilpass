// Fixed seed first: the paper fibres are random, and every render worker must print the same paper.
let seed = 7;
Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

import gsap from "gsap";
import { paint } from "@/components/ticket/paint";
import { printFontsReady } from "@/components/ticket/print";
import type { Look } from "@/components/ticket/paper";
import { createDesk, type DeskState } from "./stage";
import { FACTS, STEPS, scenes, views } from "./scenes";

declare const TIMING: Record<string, [number, number]> & { end: number };
declare const WORDS: Record<string, [string, number, number][]>;

const $ = (q: string) => document.querySelector<HTMLElement>(q)!;
const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");
/** When a word of a line is spoken. A word that is not there stops the build. */
export function at(line: string, word: string, nth = 1, end = false) {
  const hits = WORDS[line].filter(([w]) => clean(w) === word);
  if (!hits[nth - 1]) throw new Error(`No "${word}" #${nth} in ${line}`);
  return TIMING[line][0] + hits[nth - 1][end ? 2 : 1];
}

const mark = '<svg class="mark"><use href="#mk"/></svg>';
$("#facts").innerHTML = FACTS.map(([name, a, b, c, small]) => `<tr><th>${name}${small && `<small>${small}</small>`}</th>${[a, b, c].map((x) => `<td><span class="${x ? "hole" : "none"}"></span></td>`).join("")}</tr>`).join("");
$("#steps").innerHTML = STEPS.map(([name, detail], i) => `<li><span class="spot">${i + 1}${mark}<i class="disc"></i></span><strong>${name}</strong><small><span class="under">${detail}</span></small></li>`).join("");

const state: DeskState = { tear: 0, strip: 0, ticketX: 0, ticketY: 0, ticketZ: 0.05, ticketRot: 0, stubX: 0, stubY: 0, stubRot: 0, under: 0, cam: { x: 0, y: 0, dist: 20, tiltX: 0, tiltY: 0 } };

/** Sounds the picture causes, read by mix.py. */
const cues: [number, string, number][] = [];

let home = Infinity;

function film() {
  const tl = gsap.timeline({ paused: true, defaults: { ease: "power3.inOut" } });
  const cam = state.cam;
  const cue = (t: number, name: string, volume: number) => cues.push([Math.round(t * 1000) / 1000, name, volume]);

  // Frame 0: the ticket is already over the desk, a hand's width from landing.
  Object.assign(state, { ticketX: 0.1, ticketY: -0.75, ticketZ: 2.6, ticketRot: 0.16 });
  Object.assign(cam, { x: -1.7, y: 0.15, dist: 19.5, tiltX: 0.12, tiltY: 0 });
  tl.to(state, { ticketZ: 0.06, ticketRot: 0.022, ticketX: 0, duration: 0.42, ease: "power3.in" }, 0);
  cue(0.4, "land", 0.7);

  tl.to(cam, { dist: 18.5, duration: at("a1", "why") - 0.7, ease: "sine.inOut" }, 0.2);

  // "So why does it also get the wallet address?": the camera goes to the stub and stops there.
  const wallet = at("a1", "wallet");
  const why = at("a1", "why");
  tl.to("#l-yes>span", { yPercent: -112, duration: 0.5, ease: "power2.in" }, why - 0.35);
  tl.to(cam, { x: 1.62, y: -0.72, dist: 11.4, tiltX: 0.2, tiltY: 0.12, duration: 1.25 }, wallet - 1.15);

  // The other tickets leave while the camera is close, so the history has the desk to itself.
  tl.set(state, { under: 1 }, wallet + 0.15);

  // The history prints out of the top of the stub while the camera follows its header.
  const look = at("a2", "look");
  const from = look - 0.25;
  tl.to(state, { strip: 0.42, duration: 0.55, ease: "steps(12)" }, from);
  tl.to(state, { strip: 0.72, duration: 0.6, ease: "steps(10)" }, at("a2", "balance") - 0.45);
  tl.to(state, { strip: 1, duration: 0.7, ease: "steps(12)" }, at("a2", "payments") - 0.4);
  cue(from, "print1", 0.55); cue(at("a2", "balance") - 0.45, "print2", 0.5); cue(at("a2", "payments") - 0.4, "print3", 0.55);
  tl.to(cam, { x: -0.7, y: 1.28, dist: 22, tiltX: 0.1, tiltY: 0.04, duration: 1.7 }, from - 0.8);

  // "VeilPass tears it off": the paper gives way on the word.
  const tears = at("a3", "tears");
  const keeps = at("a3", "keeps");
  const address = at("a3", "address");
  tl.to(cam, { x: -1.95, y: -0.15, dist: 18.4, tiltX: 0.08, tiltY: 0, duration: 1.7 }, tears + 0.35);
  tl.to(state, { tear: 0.5, duration: 0.42, ease: "power2.in" }, tears - 0.02);
  tl.to(state, { tear: 1, duration: 0.5, ease: "power2.out" }, tears + 0.4);
  tl.to(state, { strip: 0, duration: 0.55, ease: "power2.in" }, tears + 0.55);
  tl.to(state, { stubX: 0.75, stubY: 0.2, stubRot: 0.12, duration: 0.75, ease: "power3.out" }, tears + 0.45);
  tl.to(state, { ticketX: -0.55, ticketRot: 0, duration: 0.75, ease: "power3.out" }, tears + 0.45);
  cue(tears - 0.02, "tear", 0.95); cue(tears + 0.62, "slide", 0.5);

  // Who holds which half.
  tl.set("#open", { visibility: "visible" }, 0);
  tl.fromTo("#t-app>span", { yPercent: 115 }, { yPercent: 0, duration: 0.6, ease: "power3.out" }, keeps - 0.25);
  tl.fromTo("#t-user>span", { yPercent: 115 }, { yPercent: 0, duration: 0.6, ease: "power3.out" }, address - 0.05);
  tl.to(state, { stubX: 1.0, stubRot: 0.145, duration: 0.6, ease: "power3.out" }, address - 0.05);
  cue(address, "tap", 0.45);
  home = scenes({ tl, at, cue, start: (line) => TIMING[line][0] }, state);
  cues.sort((a, b) => a[0] - b[0]);
  tl.to({}, { duration: 0.01 }, TIMING.end);
  return tl;
}

declare global { interface Window { ready?: boolean; show: (t: number) => void; T: typeof TIMING; CUES: typeof cues; } }

void Promise.all([printFontsReady(), ...[...document.images].map((i) => i.decode())]).then(() => {
  document.querySelectorAll<HTMLElement>(".paper").forEach((box) => {
    const canvas = document.createElement("canvas");
    box.prepend(canvas);
    paint(box, canvas, box.dataset.look as Look, box.dataset.perf ?? "", Number(box.dataset.bite ?? 0.34));
  });
  const desk = createDesk($("#desk") as HTMLCanvasElement);
  const place = (el: HTMLElement, x: number, y: number) => { const p = desk.project(x, y); el.style.left = `${p.x}px`; el.style.top = `${p.y - 96}px`; };
  let tl: gsap.core.Timeline | null = null;
  window.show = (t) => {
    tl ??= film();
    tl.seek(t);
    for (const [id, v] of Object.entries(views)) {
      const w = 960 / v.z, h = 540 / v.z;
      const cx = gsap.utils.clamp(w, 1440 - w, v.cx), cy = gsap.utils.clamp(h, 810 - h, v.cy);
      $(`#${id} .cam`).style.transform = `translate(${960 - cx * v.z}px,${540 - cy * v.z}px) scale(${v.z})`;
    }
    // The desk is hidden behind other scenes in between, so it is only drawn when it can be seen.
    if (t < TIMING.b1[0] + 0.4 || t > home - 0.1) desk.render(state);
    place($("#t-app"), state.ticketX - 6.6, state.ticketY + 2.06);
    place($("#t-user"), state.ticketX + 0.75 + state.stubX, state.ticketY + 2.0 + state.stubY);
  };
  window.T = TIMING;
  window.CUES = cues;
  window.ready = true;
});
