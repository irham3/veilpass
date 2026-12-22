import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import * as THREE from "three";

import { L, R, tear, ticketModel, type TicketModel } from "./model";
import type { AppKey } from "./sample";

const KEYS: AppKey[] = ["a", "b", "c"];
const HINT = 0.3;
// How far each ticket drifts from the pile while the hero scrolls away, in scene units.
const DRIFT: Record<AppKey, [number, number]> = { a: [0.35, -0.5], b: [1.5, 0.35], c: [0.9, -1.3] };
const MID = (L - R) / 2;

export type PileState = { active: AppKey; torn: boolean };
type Card = TicketModel & { p: number; layer: THREE.Group };
type Spot = { x: number; y: number; z: number; rot: number };
type Mount = { hero: HTMLElement; slot: HTMLElement; tell: (state: PileState) => void };
export type Pile = { rip: () => void; choose: (app: AppKey) => void; dispose: () => void };

/** Lets the browser paint and answer input between two heavy steps. */
const breathe = () => new Promise<void>((resolve) => { requestAnimationFrame(() => setTimeout(resolve)); });

/** Without a GPU the browser draws every frame on the CPU and the whole page stutters, so that counts as no WebGL. */
function hardwareContext(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("webgl2", { antialias: true, failIfMajorPerformanceCaveat: true });
  // Chromium does not always report SwiftShader as a caveat, so the renderer is checked by name too.
  const info = context?.getExtension("WEBGL_debug_renderer_info");
  const name = context && info ? String(context.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
  if (!context || /swiftshader|llvmpipe|software|basic render/i.test(name)) throw new Error("No hardware WebGL");
  return context;
}

/** A desk seen from above, with one sun. */
function desk(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, context: hardwareContext(canvas) });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1.6, 1, 80);
  scene.add(new THREE.AmbientLight("#f1fff7", 1.62));
  const top = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshLambertMaterial({ color: "#2c6544" }));
  top.receiveShadow = true;
  scene.add(top);
  const sun = new THREE.DirectionalLight("#fff8ea", 1.85);
  sun.position.set(-7, 8, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow, { radius: 4, blurSamples: 12, bias: -0.0004, normalBias: 0.012 });
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 9, bottom: -9, near: 2, far: 40 });
  scene.add(sun);
  const paint = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = renderer.getPixelRatio();
    if (canvas.width !== Math.floor(w * ratio) || canvas.height !== Math.floor(h * ratio)) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    renderer.render(scene, camera);
  };
  // Several tweens ask for a drawing in the same frame; the scene is rendered once for all of them.
  let frame = 0;
  const draw = () => {
    frame ||= requestAnimationFrame(() => { frame = 0; paint(); });
  };
  const dispose = () => {
    cancelAnimationFrame(frame);
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      object.geometry.dispose();
      for (const material of [object.material].flat()) {
        if (material instanceof THREE.MeshLambertMaterial) material.map?.dispose();
        material.dispose();
      }
    });
    renderer.dispose();
    renderer.forceContextLoss();
  };
  return { scene, camera, sun, draw, dispose };
}

/**
 * The pile of tickets in the hero. The canvas goes behind `hero`, the pile settles over `slot`,
 * and `tell` reports the ticket on top and whether its wallet stub is off.
 * Rejects where WebGL is unavailable or has no GPU behind it; the caller keeps the flat ticket then. Printing the three tickets is slow,
 * so each gets its own task, and nothing moves until the first frame is on the screen.
 */
export async function createPile({ hero, slot, tell }: Mount): Promise<Pile> {
  const canvas = document.createElement("canvas");
  canvas.className = "desk";
  canvas.ariaHidden = "true";
  const stage = desk(canvas);
  const { draw } = stage;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cards = {} as Record<AppKey, Card>;
  for (const key of KEYS) {
    await breathe();
    cards[key] = { ...ticketModel(key), p: 0, layer: new THREE.Group() };
    cards[key].layer.add(cards[key].group);
    stage.scene.add(cards[key].layer);
  }
  let active: AppKey = "a";
  let torn = false;
  let scale = 1;
  const say = () => tell({ active, torn });

  function places(): Record<AppKey, Spot> {
    const w = hero.clientWidth;
    const height = hero.clientHeight;
    const box = slot.getBoundingClientRect();
    const top = hero.getBoundingClientRect().top;
    const unit = (2 * 26 * Math.tan((12 * Math.PI) / 180)) / height;
    // The fanned pile measures about 10.7 by 5.3 at scale 1.
    scale = Math.min((box.width * unit) / 10.7, (box.height * unit) / 5.5);
    const x = (box.left + box.width / 2 - w / 2) * unit;
    const y = (height / 2 - (box.top - top + box.height / 2)) * unit;
    const at = (dx: number, dy: number, rot: number, z: number): Spot => ({ x: x + scale * (dx + MID * Math.cos(rot)), y: y + scale * (dy + MID * Math.sin(rot)), z, rot });
    const rest = [at(0.62, 0.72, 0.13, 0.03), at(0.12, -0.6, -0.12, 0.12)];
    const spots = {} as Record<AppKey, Spot>;
    spots[active] = at(-0.33, 0, 0.035, 0.42);
    KEYS.filter((key) => key !== active).forEach((key, i) => { spots[key] = rest[i]; });
    return spots;
  }

  function settle() {
    if (!hero.clientHeight) return;
    stage.camera.position.set(0, 0, 26);
    stage.camera.lookAt(0, 0, 0);
    const half = 5.6 * (hero.clientWidth / hero.clientHeight) + 2;
    Object.assign(stage.sun.shadow.camera, { left: -half, right: half });
    stage.sun.shadow.camera.updateProjectionMatrix();
    const to = places();
    for (const key of KEYS) {
      const { group } = cards[key];
      const spot = to[key];
      gsap.killTweensOf([group.position, group.rotation]);
      group.position.set(spot.x, spot.y, spot.z);
      group.rotation.z = spot.rot;
      group.scale.setScalar(scale);
    }
    draw();
  }

  // The desk answers the pointer and the scroll: tickets slide by height and the sun, with every shadow, follows.
  const lean = { x: 0, y: 0, scroll: 0 };
  function tilt() {
    for (const key of KEYS) {
      const { layer } = cards[key];
      const height = key === active ? 1 : 0.4;
      const [dx, dy] = DRIFT[key];
      layer.position.x = scale * (lean.x * 0.2 * height + dx * lean.scroll);
      layer.position.y = scale * (lean.y * 0.12 * height + dy * lean.scroll);
    }
    stage.sun.position.set(-7 + lean.x * 5, 8 + lean.y * 3, 13);
    draw();
  }

  /** The tickets land on the desk one after another, the top one last. */
  function deal(flatShown: boolean) {
    const away = 5.6 * (hero.clientWidth / hero.clientHeight) + 6;
    (["c", "b", "a"] as const).forEach((key, i) => {
      if (key === "a" && flatShown) return;
      const { group } = cards[key];
      const at = { delay: i * 0.16, duration: 1.05, ease: "power3.out", overwrite: "auto" } as const;
      gsap.from(group.position, { ...at, x: away, y: group.position.y - 2.4 * scale, z: 2.6, onUpdate: draw });
      gsap.from(group.rotation, { ...at, z: group.rotation.z + 1.1 - i * 0.3 });
    });
  }

  function peel(key: AppKey, p: number, duration = 0.9, ease = "power3.out") {
    const card = cards[key];
    gsap.killTweensOf(card);
    return gsap.to(card, { p, duration: still ? 0 : duration, ease, onUpdate: () => { tear(card, card.p); draw(); } });
  }

  function rip(next: boolean) {
    torn = next;
    peel(active, next ? 1 : 0, next ? 1.15 : 0.8, next ? "power2.out" : "power3.inOut");
    say();
  }

  function choose(key: AppKey) {
    if (key === active) return;
    peel(active, 0, 0.45);
    active = key;
    torn = false;
    say();
    const to = places();
    const d = still ? 0 : 1;
    for (const other of KEYS) {
      const { group } = cards[other];
      const spot = to[other];
      const timeline = gsap.timeline({ onUpdate: draw, defaults: { overwrite: "auto" } });
      if (other !== key) {
        timeline
          .to(group.position, { x: spot.x, y: spot.y, z: spot.z, duration: 0.7 * d, ease: "power2.inOut" }, 0.15 * d)
          .to(group.rotation, { z: spot.rot, duration: 0.7 * d, ease: "power2.inOut" }, 0.15 * d);
        continue;
      }
      timeline
        .to(group.position, { x: spot.x + 2.6 * scale, y: spot.y + 0.5 * scale, z: 1.3, duration: 0.38 * d, ease: "power2.out" })
        .to(group.position, { x: spot.x, y: spot.y, z: spot.z, duration: 0.55 * d, ease: "power3.inOut" })
        .to(group.rotation, { z: spot.rot, duration: 0.8 * d, ease: "power2.inOut" }, 0)
        .add(() => { if (!torn && active === key) peel(key, HINT); });
    }
  }

  const ray = new THREE.Raycaster();
  let grab: { key: AppKey; stub: boolean; x: number; y: number; from: number; moved: number } | null = null;

  function hit(event: PointerEvent) {
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2), stage.camera);
    const object = ray.intersectObjects(KEYS.map((key) => cards[key].group))[0]?.object;
    const key = object && KEYS.find((k) => cards[k].group === object.parent || cards[k].group === object.parent?.parent);
    return key ? { key, stub: object === cards[key].stub } : null;
  }

  canvas.addEventListener("pointerdown", (event) => {
    const target = hit(event);
    if (!target) return;
    grab = { ...target, x: event.clientX, y: event.clientY, from: cards[target.key].p, moved: 0 };
    if (target.key === active && target.stub) {
      gsap.killTweensOf(cards[active]);
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener("pointermove", (event) => {
    if (!grab) {
      const target = hit(event);
      canvas.style.cursor = !target ? "" : target.key !== active ? "pointer" : target.stub ? "grab" : "";
      return;
    }
    const dx = event.clientX - grab.x;
    grab.moved = Math.max(grab.moved, Math.hypot(dx, event.clientY - grab.y));
    if (grab.key === active && grab.stub) {
      canvas.style.cursor = "grabbing";
      const card = cards[active];
      card.p = Math.min(1, Math.max(0, grab.from + dx / 190));
      tear(card, card.p);
      draw();
    }
  });
  const drop = () => {
    if (!grab) return;
    const { key, stub, moved } = grab;
    grab = null;
    canvas.style.cursor = "";
    if (key !== active) {
      if (moved < 6) choose(key);
    } else if (stub) {
      rip(moved < 6 ? !torn : cards[active].p > 0.5);
    }
  };
  canvas.addEventListener("pointerup", drop);
  canvas.addEventListener("pointercancel", drop);

  await breathe();
  canvas.style.visibility = "hidden";
  hero.prepend(canvas);
  // The observer also reports once at the start; only a real resize may interrupt the deal.
  let size = `${hero.clientWidth} ${hero.clientHeight}`;
  const observer = new ResizeObserver(() => {
    const next = `${hero.clientWidth} ${hero.clientHeight}`;
    if (next === size) return;
    size = next;
    settle();
  });
  observer.observe(hero);
  settle();
  // The hidden first frame compiled the shaders and uploaded the prints; the deal starts from a quiet thread.
  await breathe();
  await breathe();
  canvas.style.visibility = "";
  const flat = slot.querySelector(".ticket")?.getBoundingClientRect();
  hero.dataset.scene = "";
  say();
  let hint: gsap.core.Tween | undefined;
  let leaving: ScrollTrigger | undefined;
  const follow = (event: PointerEvent) => {
    if (event.pointerType !== "mouse" || grab) return;
    const box = hero.getBoundingClientRect();
    gsap.to(lean, { x: ((event.clientX - box.left) / box.width) * 2 - 1, y: 1 - ((event.clientY - box.top) / box.height) * 2, duration: 1.1, ease: "power2.out", overwrite: "auto", onUpdate: tilt });
  };
  if (still) {
    cards.a.p = HINT;
    tear(cards.a, HINT);
    draw();
  } else {
    deal(Boolean(flat && flat.left < window.innerWidth));
    hint = peel("a", HINT, 1.1, "power2.inOut").delay(1.45);
    hero.addEventListener("pointermove", follow);
    leaving = ScrollTrigger.create({ trigger: hero, start: 0, end: "bottom top", onUpdate: ({ progress }) => { lean.scroll = progress; tilt(); } });
  }

  return {
    rip: () => rip(!torn),
    choose,
    dispose: () => {
      hint?.kill();
      leaving?.kill();
      gsap.killTweensOf(lean);
      hero.removeEventListener("pointermove", follow);
      observer.disconnect();
      for (const key of KEYS) gsap.killTweensOf([cards[key], cards[key].group.position, cards[key].group.rotation]);
      stage.dispose();
      canvas.remove();
      delete hero.dataset.scene;
    },
  };
}
