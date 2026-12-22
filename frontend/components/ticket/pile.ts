import gsap from "gsap";
import * as THREE from "three";

import { L, R, tear, ticketModel, type TicketModel } from "./model";
import type { AppKey } from "./sample";

const KEYS: AppKey[] = ["a", "b", "c"];
const HINT = 0.3;
const MID = (L - R) / 2;

export type PileState = { active: AppKey; torn: boolean };
type Card = TicketModel & { p: number };
type Spot = { x: number; y: number; z: number; rot: number };
type Mount = { hero: HTMLElement; slot: HTMLElement; tell: (state: PileState) => void };
export type Pile = { rip: () => void; choose: (app: AppKey) => void; dispose: () => void };

/** A desk seen from above, with one sun. */
function desk(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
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
  const draw = () => {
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
  const dispose = () => {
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
 * Throws where WebGL is unavailable; the caller keeps the flat ticket then.
 */
export function createPile({ hero, slot, tell }: Mount): Pile {
  const canvas = document.createElement("canvas");
  canvas.className = "desk";
  canvas.ariaHidden = "true";
  const stage = desk(canvas);
  const { draw } = stage;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const cards = {} as Record<AppKey, Card>;
  for (const key of KEYS) {
    cards[key] = { ...ticketModel(key), p: 0 };
    stage.scene.add(cards[key].group);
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

  hero.prepend(canvas);
  hero.dataset.scene = "";
  const observer = new ResizeObserver(settle);
  observer.observe(hero);
  settle();
  say();
  let hint: gsap.core.Tween | undefined;
  if (still) {
    cards.a.p = HINT;
    tear(cards.a, HINT);
    draw();
  } else {
    hint = peel("a", HINT, 1.1, "power2.inOut").delay(0.7);
  }

  return {
    rip: () => rip(!torn),
    choose,
    dispose: () => {
      hint?.kill();
      observer.disconnect();
      for (const key of KEYS) gsap.killTweensOf([cards[key], cards[key].group.position, cards[key].group.rotation]);
      stage.dispose();
      canvas.remove();
      delete hero.dataset.scene;
    },
  };
}
