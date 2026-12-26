// The opening on the desk: the product's own ticket model, seen by a camera that can move.
import * as THREE from "three";
import { L, R, tear, ticketModel } from "@/components/ticket/model";
import { INK, PAPER, fibres, fontFamilies, security } from "@/components/ticket/print";

const STRIP = { w: 2.62, h: 4.7 };
// How much of the strip stays under the stub when it is all the way out.
const TUCK = 0.3;
const PX = 230;
// Made-up rows for a made-up wallet; the strip says so in its first line.
const ROWS = [["Balance", "8,214 XLM"], ["Sent", "250 XLM"], ["Received", "120 USDC"], ["Sent", "75 USDC"], ["Received", "40 XLM"]];

function stripTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = STRIP.w * PX;
  canvas.height = STRIP.h * PX;
  const x = canvas.getContext("2d")!;
  x.scale(PX, PX);
  security(x, STRIP.w, STRIP.h, [PAPER, "#eeebe2"], 14);
  fibres(x, STRIP.w, STRIP.h);
  const { head, sans } = fontFamilies();
  const type = (text: string, px: number, py: number, size: number, family: string, weight: number, align: CanvasTextAlign = "left") => {
    x.save();
    x.translate(px, py);
    x.scale(0.01, 0.01);
    x.font = `${weight} ${size * 100}px ${family}`;
    if (family === head) x.fontStretch = "condensed";
    x.fillStyle = INK;
    x.textAlign = align;
    x.fillText(text, 0, 0);
    x.restore();
  };
  type("Public history", 0.24, 0.62, 0.36, head, 800);
  type("Example wallet", 0.24, 0.94, 0.2, sans, 600);
  ROWS.forEach(([kind, amount], i) => {
    const y = 1.55 + i * 0.66;
    x.fillStyle = "rgba(11,15,14,.28)";
    x.fillRect(0.24, y - 0.42, STRIP.w - 0.48, 0.012);
    type(kind, 0.24, y, 0.235, sans, 400);
    type(amount, STRIP.w - 0.24, y, 0.235, sans, 600, "right");
  });
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 16;
  return texture;
}

export type Shot = { x: number; y: number; dist: number; tiltX: number; tiltY: number };
export type DeskState = { tear: number; strip: number; ticketX: number; ticketY: number; ticketZ: number; ticketRot: number; stubX: number; stubY: number; stubRot: number; cam: Shot; under: number };

export function createDesk(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(1920, 1080, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#2c6544");
  const camera = new THREE.PerspectiveCamera(24, 16 / 9, 1, 80);
  scene.add(new THREE.AmbientLight("#f1fff7", 1.62));
  const top = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshLambertMaterial({ color: "#2c6544" }));
  top.receiveShadow = true;
  scene.add(top);
  const sun = new THREE.DirectionalLight("#fff8ea", 1.85);
  sun.position.set(-7, 8, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow, { radius: 4, blurSamples: 16, bias: -0.0004, normalBias: 0.012 });
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 10, bottom: -10, near: 2, far: 40 });
  scene.add(sun);

  const hero = ticketModel("a");
  const under = { b: ticketModel("b"), c: ticketModel("c") };
  scene.add(hero.group, under.b.group, under.c.group);

  // The strip hangs from the stub, so whatever happens to the stub happens to the history too.
  const slip = new THREE.Mesh(new THREE.PlaneGeometry(STRIP.w, STRIP.h), new THREE.MeshLambertMaterial({ map: stripTexture() }));
  slip.castShadow = slip.receiveShadow = true;
  hero.stub.add(slip);

  return {
    render(s: DeskState) {
      const { group, stub } = hero;
      group.position.set(s.ticketX, s.ticketY, s.ticketZ);
      group.rotation.z = s.ticketRot;
      tear(hero, s.tear);
      stub.position.x += s.stubX;
      stub.position.y += s.stubY;
      stub.rotation.z += s.stubRot;
      // It feeds out past the stub's upper edge, header first; the part still inside is not drawn.
      const shown = STRIP.h * s.strip;
      slip.visible = shown > TUCK;
      if (slip.visible) {
        slip.geometry.dispose();
        slip.geometry = new THREE.PlaneGeometry(STRIP.w, shown);
        const uv = slip.geometry.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (1 - uv.getY(i)) * s.strip);
        slip.position.set(R / 2, 2 - TUCK + shown / 2, -0.008);
      }
      under.b.group.position.set(5.9 + s.under * 9, 5.2, 0.03);
      under.b.group.rotation.z = -0.42;
      under.c.group.position.set(-7.4 - s.under * 9, -5.4, 0.03);
      under.c.group.rotation.z = 0.3;
      const { x, y, dist, tiltX, tiltY } = s.cam;
      camera.position.set(x + dist * Math.sin(tiltY), y - dist * Math.sin(tiltX), dist * Math.cos(tiltX) * Math.cos(tiltY));
      camera.lookAt(x, y, 0);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    },
    /** Screen pixels for a point on the desk, so page text can sit on paper that the camera is moving. */
    project(x: number, y: number, z = 0) {
      const v = new THREE.Vector3(x, y, z).project(camera);
      return { x: (v.x + 1) * 960, y: (1 - v.y) * 540 };
    },
  };
}
export { L, R };
