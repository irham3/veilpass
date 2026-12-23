import * as THREE from "three";

import { APP_SAMPLES, type AppKey } from "./sample";
import { CORAL, INK, INK9, MINT, MINT5, MINT7, PAPER, fibres, fontFamilies, mark, rosette, security } from "./print";

// The ticket lies along x with the perforation at x = 0: the app's half to the left, the wallet stub to the right.
export const L = 6.6;
export const R = 2.9;
const H = 4;
const CORNER = 0.26;
const BITE = 0.15;
const STEP = 0.2;
const HOLE = 0.052;
const PUNCH = { x: -1.24, y: 0.4, size: 0.74 };
const PX = 260;
const h = H / 2;

const STOCK: Record<AppKey, { ground: string; tint: string; rose: string; stub: string; stubTint: string; stubInk: string; n: number }> = {
  a: { ground: MINT, tint: "#9fe6bb", rose: MINT7, stub: INK9, stubTint: "#1d2623", stubInk: MINT, n: 9 },
  b: { ground: CORAL, tint: "#f77f68", rose: INK9, stub: PAPER, stubTint: "#e8e5dc", stubInk: INK, n: 5 },
  c: { ground: PAPER, tint: "#e4e0d2", rose: MINT7, stub: MINT5, stubTint: "#69bc8d", stubInk: INK, n: 14 },
};

export type TicketModel = { group: THREE.Group; own: THREE.Mesh; stub: THREE.Mesh };

type Point = [number, number];

const arc = (cx: number, cy: number, r: number, from: number, to: number, n = 14): Point[] =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / n) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });

// Torn paper is never straight: both halves share these fibres, so they fit back together.
const tooth = Array.from({ length: 200 }, (_, i) => 0.016 * Math.sin(i * 12.9898) * Math.cos(i * 4.1));

function perforation(side: -1 | 1): Point[] {
  const out: Point[] = [];
  const top = H / 2 - BITE;
  const count = Math.floor((2 * top) / STEP);
  const start = -((count - 1) * STEP) / 2;
  for (let k = 0; k < count; k++) {
    const y = start + k * STEP;
    for (let j = 0; j < 4; j++) out.push([tooth[k * 4 + j], y - STEP / 2 + 0.01 + (j / 3) * (STEP / 2 - HOLE - 0.02)]);
    out.push(...arc(0, y, HOLE, -90, side < 0 ? -270 : 90, 10));
    out.push([tooth[k * 4 + 5], y + STEP / 2 - 0.02]);
  }
  return out;
}

const outline = (points: Point[]) => new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));

function appShape() {
  const shape = outline([...arc(-L, -h, CORNER, 90, 0), ...arc(0, -h, BITE, 180, 90), ...perforation(-1), ...arc(0, h, BITE, 270, 180), ...arc(-L, h, CORNER, 0, -90)]);
  // The conductor's punch is the VeilPass mark: the proof was checked.
  const k = PUNCH.size / 64;
  const at = (points: Point[]) => new THREE.Path(points.map(([x, y]) => new THREE.Vector2(PUNCH.x + (x - 32) * k, PUNCH.y + (33 - y) * k)));
  shape.holes.push(
    at([[6, 8], [28, 22], [28, 42], [30.5, 47], [30.5, 57], [6, 40]]),
    at([[58, 8], [36, 22], [36, 42], [33.5, 47], [33.5, 57], [58, 40]]),
  );
  return shape;
}

const stubShape = () => outline([...arc(0, -h, BITE, 90, 0), ...arc(R, -h, CORNER, 180, 90), ...arc(R, h, CORNER, -90, -180), ...arc(0, h, BITE, 0, -90), ...perforation(1).reverse()]);

/** Safari can't pick a variable font's condensed width on a canvas, so its headings are squeezed to the same measure. */
const CONDENSED_RATIO = 0.79;

/** Both halves printed on one sheet, so the tear runs through a single texture. */
function print(app: AppKey) {
  const look = STOCK[app];
  const { host, id } = APP_SAMPLES[app];
  const fonts = fontFamilies();
  const canvas = document.createElement("canvas");
  canvas.width = (L + R) * PX;
  canvas.height = H * PX;
  const x = canvas.getContext("2d")!;
  x.scale(PX, PX);
  const canCondense = "fontStretch" in CanvasRenderingContext2D.prototype;
  const type = (text: string, px: number, py: number, size: number, color: string, family = fonts.head, weight = 800) => {
    x.font = `${weight} ${size * 100}px ${family}`;
    const heading = family === fonts.head;
    if (heading && canCondense) x.fontStretch = "condensed";
    x.fillStyle = color;
    x.save();
    x.translate(px, py);
    x.scale(heading && !canCondense ? 0.01 * CONDENSED_RATIO : 0.01, 0.01);
    x.fillText(text, 0, 0);
    x.restore();
  };

  security(x, L, H, [look.ground, look.tint], look.n);
  x.save();
  x.beginPath();
  x.rect(L, 0, R, H);
  x.clip();
  x.translate(L, 0);
  security(x, R, H, [look.stub, look.stubTint], look.n);
  x.restore();
  fibres(x, L + R, H);

  const cx = L + PUNCH.x;
  const cy = h - PUNCH.y;
  x.fillStyle = look.ground;
  x.beginPath();
  x.arc(cx, cy, 0.5, 0, 7);
  x.fill();
  x.globalAlpha = 0.9;
  rosette(x, cx, cy, 0.96, look.n, look.rose, 0.011);
  x.globalAlpha = 1;

  mark(x, 0.42, 0.34, 0.56, INK, look.ground);
  type("VeilPass", 1.08, 0.76, 0.4, INK);
  type("Eligible", 0.41, 2.26, 1.32, INK);
  type(id, 0.45, 3.08, 0.38, INK, fonts.mono, 500);
  type(`Only good at ${host}`, 0.45, 3.55, 0.25, INK, fonts.sans, 600);
  type("Wallet", L + 0.42, 0.74, 0.3, look.stubInk, fonts.sans, 600);
  type("GBRP", L + 0.4, 1.8, 0.95, look.stubInk);
  type("6K2P", L + 0.4, 2.64, 0.95, look.stubInk);
  type("Stays with you", L + 0.42, 3.55, 0.3, look.stubInk, fonts.sans, 600);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  texture.repeat.set(1 / (L + R), 1 / H);
  texture.offset.set(L / (L + R), 0.5);
  return texture;
}

function sheet(shape: THREE.Shape, face: THREE.Material, edge: string) {
  const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: false, curveSegments: 24 }), [face, new THREE.MeshLambertMaterial({ color: edge })]);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

export function ticketModel(app: AppKey): TicketModel {
  const group = new THREE.Group();
  const face = new THREE.MeshLambertMaterial({ map: print(app) });
  const own = sheet(appShape(), face, STOCK[app].ground);
  const stub = sheet(stubShape(), face, STOCK[app].stub);
  // Ink behind the punched mark, so it reads as the logo whatever lies underneath.
  const back = new THREE.Mesh(new THREE.PlaneGeometry(PUNCH.size, PUNCH.size), new THREE.MeshBasicMaterial({ color: INK }));
  back.position.set(PUNCH.x, PUNCH.y, 0.001);
  own.add(back);
  group.add(own, stub);
  return { group, own, stub };
}

/** Peels the stub open around the last perforation, then carries it away. `p` runs from 0 (whole) to 1 (apart). */
export function tear({ own, stub }: TicketModel, p: number) {
  const open = Math.min(1, p / 0.5);
  const away = Math.max(0, (p - 0.5) / 0.5);
  const ease = away * away * (3 - 2 * away);
  const a = 0.2 * open;
  stub.rotation.z = -a + 0.07 * ease;
  stub.position.set(-h * Math.sin(a) * (1 - ease) + 0.62 * ease, (h * Math.cos(a) - h) * (1 - ease) - 0.14 * ease, 0.14 * Math.min(1, p * 5));
  own.position.x = -0.14 * ease;
}
