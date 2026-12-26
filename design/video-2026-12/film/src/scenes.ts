// Every scene after the opening. Moves start on the word that names them.
import gsap from "gsap";
import type { DeskState } from "./stage";

type Kit = { tl: gsap.core.Timeline; at: (line: string, word: string, nth?: number, end?: boolean) => number; start: (line: string) => number; cue: (t: number, name: string, volume: number) => void };
export type View = { cx: number; cy: number; z: number };
/** What each captured page shows, in the page's own 1440 x 810 pixels. */
export const views: Record<"pa" | "pb" | "pr", View> = {
  pa: { cx: 720, cy: 405, z: 4 / 3 },
  pb: { cx: 720, cy: 405, z: 4 / 3 },
  pr: { cx: 1023, cy: 575, z: 2.3 },
};

export const STEPS = [
  ["Connect Varial", "First prompt: share your address with VeilPass"],
  ["Check the wallet", "VeilPass confirms the network and the balance"],
  ["Sign a message", "Second prompt: not a transaction, moves no funds"],
  ["Save the credential", "It is stored only in this browser"],
];
export const FACTS = [["Wallet address", 0, 0, 1, ""], ["Wallet balance", 0, 0, 1, "at enrollment only"], ["Private app ID", 1, 0, 0, ""], ["Proof and public inputs", 1, 0, 0, ""], ["IP address and timing", 1, 1, 1, ""]] as const;

const out = "power3.out";
const glide = "power3.inOut";

export function scenes({ tl, at, start, cue }: Kit, desk: DeskState) {
  /** The next scene covers the last one from the right, perforated edge first. */
  const enter = (id: string, t: number, before?: string) => {
    tl.set(id, { visibility: "visible" }, t).fromTo(id, { xPercent: 102 }, { xPercent: 0, duration: 0.75, ease: glide }, t);
    // Parts of a scene can set their own visibility, so the scene also goes to zero opacity.
    if (before) tl.set(before, { visibility: "hidden", opacity: 0 }, t + 0.76);
    cue(t + 0.12, "slide", 0.5);
  };
  const punch = (card: string, t: number, v = 0.8) => {
    tl.fromTo(card, { y: 9 }, { y: 0, duration: 0.28, ease: out, immediateRender: false }, t);
    cue(t, "punch", v);
  };

  // b1, b2: one address given to two apps, then two tickets that share nothing.
  enter("#pair", start("b1") - 0.55, "#open");
  const same = at("b1", "same");
  tl.fromTo("#pair .a .stub", { y: -820, rotation: -5 }, { y: 0, rotation: -2, duration: 0.45, ease: "power3.in" }, same - 0.5);
  tl.fromTo("#pair .b .stub", { y: -820, rotation: 6 }, { y: 0, rotation: 2, duration: 0.45, ease: "power3.in" }, same - 0.3);
  cue(same - 0.06, "land", 0.6); cue(same + 0.14, "land", 0.6);
  tl.fromTo("#pair .strap", { y: 300 }, { y: 0, duration: 0.5, ease: out }, at("b1", "same", 2) - 0.2);
  cue(at("b1", "same", 2) - 0.15, "slide", 0.5);
  const each = at("b2", "each");
  tl.to("#pair .stub", { y: 900, rotation: "+=7", duration: 0.55, ease: "power2.in", stagger: 0.08 }, start("b2") + 0.05);
  tl.fromTo("#pair .a .ticket", { y: -900 }, { y: 0, duration: 0.6, ease: out }, each - 0.15);
  tl.fromTo("#pair .b .ticket", { y: -900 }, { y: 0, duration: 0.6, ease: out }, each + 0.1);
  cue(each - 0.1, "slide", 0.5); cue(each + 0.15, "slide", 0.5);
  tl.fromTo("#pair .known", { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.5, ease: "steps(14)" }, at("b2", "link") + 0.1);
  tl.fromTo("#pair .note", { opacity: 0 }, { opacity: 1, duration: 0.3 }, each + 0.4);
  const dont = at("b2", "dont");
  tl.to("#pair .strap.l", { x: -60, rotation: -9, duration: 0.3, ease: "power2.out" }, dont).to("#pair .strap.r", { x: 60, rotation: 8, duration: 0.3, ease: "power2.out" }, dont);
  tl.to("#pair .strap", { y: 420, duration: 0.5, ease: "power2.in" }, dont + 0.32);
  cue(dont - 0.02, "tear", 0.45);

  // c1, c2: the enrollment card gets its four holes.
  enter("#enroll", start("c1") - 0.6, "#pair");
  const hole = (i: number, t: number) => {
    const spot = `#steps li:nth-child(${i}) .spot`;
    tl.set(spot, { backgroundColor: "#0b0f0e", borderColor: "#0b0f0e", color: "transparent" }, t);
    tl.fromTo(`${spot} .mark`, { opacity: 0, scale: 1.6 }, { opacity: 1, scale: 1, duration: 0.25, ease: out }, t);
    tl.set(`${spot} .disc`, { opacity: 1 }, t).to(`${spot} .disc`, { y: 900, x: i % 2 ? 60 : -60, rotation: i % 2 ? 160 : -160, duration: 0.75, ease: "power2.in" }, t).set(`${spot} .disc`, { opacity: 0 }, t + 0.76);
    punch("#enroll .card", t);
  };
  hole(1, at("c1", "connect"));
  hole(2, at("c1", "then") - 0.12);
  hole(3, at("c1", "sign"));
  tl.fromTo("#s-name", { y: -170 }, { y: 0, duration: 0.55, ease: out }, at("c1", "used") - 0.1).to("#s-name", { y: -170, duration: 0.45, ease: "power2.in" }, at("c1", "connect") + 0.75).set("#s-name", { visibility: "hidden" }, at("c1", "connect") + 1.25);
  cue(at("c1", "used") - 0.05, "slide", 0.4);
  tl.fromTo("#steps li:nth-child(3) .under", { "--u": "0%" }, { "--u": "100%", duration: 0.8, ease: "none" }, at("c1", "not") + 0.1);
  const rule = at("c2", "checks");
  tl.to("#enroll .punch", { y: -541, duration: 1, ease: glide }, start("c2") - 0.5);
  tl.fromTo("#enroll .rule", { y: 620 }, { y: 0, duration: 0.6, ease: out }, rule - 0.15);
  cue(rule - 0.1, "slide", 0.5);
  tl.fromTo("#enroll .rule .line>span", { yPercent: 115 }, { yPercent: 0, duration: 0.45, ease: out }, at("c2", "xlm") + 0.1);
  cue(at("c2", "xlm") + 0.1, "tap", 0.5);
  const keeps = at("c2", "keeps");
  tl.fromTo("#enroll .keep", { x: 900 }, { x: 0, duration: 0.6, ease: out }, at("c2", "browser") - 0.2);
  tl.fromTo("#enroll .keep .paper", { y: -420 }, { y: 0, duration: 0.45, ease: "power3.in" }, keeps - 0.1);
  hole(4, keeps + 0.35);

  // d1 to d3: the recorded Testnet run.
  enter("#shots", start("d1") - 0.6, "#enroll");
  const press = at("d1", "log");
  const win = at("d1", "window");
  const makes = at("d1", "makes");
  const pointer = "#pointer";
  tl.to(views.pa, { cx: 480, cy: 480, z: 2, duration: 1.3, ease: glide }, at("d1", "live") + 0.1);
  tl.set(pointer, { visibility: "visible" }, press - 1).fromTo(pointer, { x: 1100, y: 1100 }, { x: 350, y: 664, duration: 0.95, ease: "power2.inOut" }, press - 1);
  const click = (t: number) => { tl.to(pointer, { scale: 0.86, duration: 0.07, yoyo: true, repeat: 1 }, t - 0.05); cue(t, "click", 0.9); };
  click(press + 0.12);
  tl.set("#pa .wait", { visibility: "visible" }, press + 0.18);
  tl.set("#popup", { visibility: "visible" }, win - 0.3).fromTo("#popup", { y: 1040 }, { y: 0, duration: 0.6, ease: out }, win - 0.3);
  cue(win - 0.25, "slide", 0.6);
  tl.to(pointer, { x: 1430, y: 815, duration: 0.8, ease: "power2.inOut" }, makes - 0.95);
  click(makes);
  tl.set("#popup .prove, #popup .ring", { visibility: "visible" }, makes + 0.06);
  tl.to("#popup .ring b", { rotation: 1080, duration: 4.5, ease: "none" }, makes + 0.06);
  tl.set("#cut", { visibility: "visible" }, makes + 0.2);
  tl.set(pointer, { visibility: "hidden" }, makes + 0.9);
  const yes = at("d2", "yes");
  tl.set("#cut", { visibility: "hidden" }, start("d2") - 0.15);
  tl.to("#popup", { y: 1040, duration: 0.45, ease: "power2.in" }, start("d2") - 0.15);
  tl.to(views.pa, { cx: 960, cy: 380, z: 2, duration: 0.95, ease: glide }, start("d2") - 0.2);
  tl.set("#pa .in", { visibility: "visible" }, yes - 0.02);
  cue(yes, "land", 0.7);
  tl.to(views.pa, { cx: 1023, cy: 575, z: 2.3, duration: 0.8, ease: glide }, at("d2", "private") - 0.45);
  tl.to("#pa .hl.id", { scaleX: 1, duration: 0.45, ease: "power2.out" }, at("d2", "id") - 0.05);
  tl.to("#pa .hl.none", { scaleX: 1, duration: 0.4, ease: "power2.out" }, at("d2", "not"));
  cue(at("d2", "not"), "tap", 0.55);
  // App B covers App A; going back uncovers the page of the second login.
  const b = start("d3") - 0.45;
  tl.set("#pb", { visibility: "visible", zIndex: 2 }, b).fromTo("#pb", { xPercent: 101 }, { xPercent: 0, duration: 0.7, ease: glide }, b);
  tl.set("#pa", { opacity: 0 }, b + 0.72);
  cue(b + 0.1, "slide", 0.5);
  const yes2 = at("d3", "yes");
  tl.set("#pb .in", { visibility: "visible" }, yes2 - 0.02);
  cue(yes2, "land", 0.7);
  tl.to(views.pb, { cx: 1023, cy: 575, z: 2.3, duration: 0.8, ease: glide }, at("d3", "different") - 0.5);
  tl.to("#pb .hl.id", { scaleX: 1, duration: 0.45, ease: "power2.out" }, at("d3", "id") - 0.1);
  const back = at("d3", "back");
  tl.set("#pr", { visibility: "visible" }, back - 0.3).to("#pb", { xPercent: 101, duration: 0.7, ease: glide }, back - 0.2);
  cue(back - 0.1, "slide", 0.5);
  const kept = at("d3", "id", 2);
  tl.set("#ids", { visibility: "visible" }, kept - 0.6).fromTo("#ids", { y: 420 }, { y: 0, duration: 0.85, ease: "steps(10)" }, kept - 0.6);
  cue(kept - 0.6, "print3", 0.6);

  // e1 to e3: the call, the two routes, the answer.
  enter("#code", start("e1") - 0.6, "#shots");
  const row = 63.2;
  const line = (n: number) => 92 + 20 + (n - 1) * row;
  gsap.utils.toArray<HTMLElement>("#code .cl").forEach((el, i) => tl.fromTo(el, { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.34, ease: "steps(14)" }, at("e1", "login") - 0.35 + i * 0.13));
  tl.set("#code .dot", { y: line(2), scale: 0 }, start("e1") - 0.7);
  tl.to("#code .dot", { scale: 1, duration: 0.25, ease: out }, at("e1", "address") - 0.1);
  tl.to("#code .dot", { y: line(6), duration: 0.35, ease: glide }, at("e1", "gate") - 0.2);
  tl.to("#code .dot", { y: line(5), duration: 0.35, ease: glide }, at("e1", "wait") - 0.2);
  tl.fromTo("#code .got", { "--u": "0%" }, { "--u": "100%", duration: 0.4, ease: "power2.out" }, at("e1", "result") - 0.05);
  const say = (from: number, t: number) => {
    tl.to(`#code .say:nth-child(${from})>span`, { yPercent: -106, duration: 0.4, ease: "power2.in" }, t - 0.3);
    tl.to(`#code .say:nth-child(${from + 1})>span`, { yPercent: 0, duration: 0.5, ease: out }, t + 0.1);
  };
  tl.set("#code .say:nth-child(n+2):nth-child(-n+3)>span", { yPercent: 106 }, 0);
  say(1, at("e2", "server"));
  tl.to("#code .dot", { scale: 0, duration: 0.2 }, start("e2") - 0.2);
  tl.fromTo("#r1", { y: -420 }, { y: 0, duration: 0.55, ease: out }, at("e2", "makes") - 0.3);
  tl.fromTo("#r2", { y: -420 }, { y: 0, duration: 0.55, ease: out }, at("e2", "checks") - 0.35);
  cue(at("e2", "makes") - 0.25, "slide", 0.5); cue(at("e2", "checks") - 0.3, "slide", 0.5);
  tl.fromTo("#r2 .line>span", { yPercent: 115 }, { yPercent: 0, duration: 0.45, ease: out }, at("e2", "starts"));
  const all = at("e3", "everything");
  say(2, start("e3") + 0.2);
  tl.to("#code .route", { y: 560, duration: 0.5, ease: "power2.in", stagger: 0.06 }, start("e3") - 0.2);
  tl.fromTo("#code .slot .receipt", { yPercent: -102 }, { yPercent: 0, duration: 1.15, ease: "steps(12)" }, all - 0.25);
  cue(all - 0.25, "print3", 0.8);
  tl.fromTo("#code .not", { x: 0 }, { x: 16, duration: 0.3, ease: out }, at("e3", "no") + 0.05);
  cue(at("e3", "no") + 0.05, "tap", 0.5);

  // f1: two refusals.
  enter("#refuse", start("f1") - 0.6, "#code");
  tl.set("#f2", { x: 1000 }, start("f1") - 0.7).to("#f2", { x: 0, duration: 0.65, ease: out }, at("f1", "log") - 0.35);
  cue(at("f1", "log") - 0.3, "slide", 0.5);
  [1, 2].forEach((n) => {
    const t = at("f1", "refused", n);
    tl.set(`#f${n} .stamp`, { opacity: 0 }, 0).set(`#f${n} .stamp`, { opacity: 1 }, t - 0.12);
    tl.fromTo(`#f${n} .stamp`, { scale: 1.5, rotation: -3 }, { scale: 1, rotation: -8, duration: 0.14, ease: "power3.in" }, t - 0.12);
    tl.fromTo(`#f${n} code`, { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.4, ease: "steps(16)" }, t + 0.15);
    cue(t, "stamp", 0.9);
  });

  // g1, g2: what it does not hide.
  enter("#sight", start("g1") - 0.6, "#refuse");
  const fact = (r: number, c: number, t: number) => {
    tl.set(`#facts tr:nth-child(${r}) td:nth-of-type(${c}) .hole`, { opacity: 1 }, t);
    punch("#sight .chart", t, 0.7);
  };
  tl.set("#facts .hole", { opacity: 0 }, 0);
  tl.set("#facts tr:nth-child(3) .hole, #facts tr:nth-child(4) .hole", { opacity: 1 }, 0);
  fact(1, 3, at("g1", "address"));
  const ip = at("g1", "ip");
  fact(5, 1, ip); fact(5, 2, ip + 0.22); fact(5, 3, ip + 0.44);
  fact(2, 3, at("g1", "balance"));
  tl.fromTo("#facts small", { clipPath: "inset(0% 100% 0% 0%)" }, { clipPath: "inset(0% 0% 0% 0%)", duration: 0.5, ease: "steps(14)" }, at("g1", "enrollment") - 0.1);
  enter("#limits", start("g2") - 0.6, "#sight");
  tl.fromTo("#limits h2>span", { yPercent: 104 }, { yPercent: 0, duration: 0.6, ease: out }, start("g2") - 0.2);
  tl.fromTo("#limits .logs", { y: 780 }, { y: 0, duration: 0.65, ease: out }, at("g2", "server") - 0.3);
  tl.fromTo("#limits .logs .paper", { x: 1100 }, { x: 0, duration: 0.45, ease: "power3.in" }, at("g2", "out") - 0.45);
  cue(at("g2", "out"), "land", 0.7); cue(at("g2", "server") - 0.25, "slide", 0.5);

  // h1: the desk again, ticket whole.
  const home = start("h1") - 0.65;
  tl.set(desk, { tear: 0, strip: 0, stubX: 0, stubY: 0, stubRot: 0, under: 0.14, ticketX: 0, ticketY: -0.75, ticketZ: 3.2, ticketRot: 0.15 }, home - 0.05);
  tl.set(desk.cam, { x: 1.2, y: 1.45, dist: 24, tiltX: 0.08, tiltY: 0 }, home - 0.05);
  tl.set("#end", { visibility: "visible" }, home - 0.05);
  tl.to("#limits", { xPercent: -102, duration: 0.75, ease: glide }, home).set("#limits", { visibility: "hidden" }, home + 0.76);
  cue(home + 0.1, "slide", 0.5);
  tl.to(desk, { ticketZ: 0.06, ticketRot: 0.022, duration: 0.45, ease: "power3.in" }, home + 0.45);
  cue(home + 0.88, "land", 0.7);
  tl.fromTo("#n1", { y: -240 }, { y: 0, duration: 0.5, ease: out }, at("h1", "mainnet") - 0.25);
  tl.fromTo("#n2", { y: -240 }, { y: 0, duration: 0.5, ease: out }, at("h1", "testnet") - 0.25);
  cue(at("h1", "mainnet") - 0.2, "slide", 0.4); cue(at("h1", "testnet") - 0.2, "slide", 0.4);
  tl.fromTo("#e-start>span", { yPercent: 115 }, { yPercent: 0, duration: 0.5, ease: out }, at("h1", "copy") - 0.15);
  tl.fromTo("#e-url>span", { yPercent: 115 }, { yPercent: 0, duration: 0.6, ease: out }, at("h1", "veil") - 0.2);
  cue(at("h1", "veil"), "tap", 0.6);
  return home;
}
