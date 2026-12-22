/** Canvas printing shared by the flat tickets in the page and the three.js tickets on the desk. */
export const INK = "#0b0f0e";
export const INK9 = "#121615";
export const PAPER = "#f5f2e9";
export const MINT = "#b9f5d0";
export const MINT5 = "#75c99a";
export const MINT7 = "#397d55";
export const CORAL = "#ff8f78";

export const MARK = ["M6 8 29 22v20l3 5v11L6 40Z", "m58 8-23 14v20l-3 5v11l26-18Z"];
const SLIT = "m29.75 33 4.5-3v14L32 48l-2.25-4Z";

/** The self-hosted families, read from the variables next/font sets on <html>. */
export function fontFamilies() {
  const style = getComputedStyle(document.documentElement);
  const family = (name: string) => style.getPropertyValue(name).trim() || "sans-serif";
  return { head: family("--font-archivo"), sans: family("--font-plex-sans"), mono: family("--font-plex-mono") };
}

/** Resolves once the three printed faces are usable on a canvas. */
export function printFontsReady(): Promise<unknown> {
  const { head, sans, mono } = fontFamilies();
  return Promise.all([`800 40px ${head}`, `600 40px ${sans}`, `500 40px ${mono}`].map((font) => document.fonts.load(font))).catch(() => undefined);
}

export function mark(x: CanvasRenderingContext2D, px: number, py: number, size: number, color: string, slit: string) {
  x.save();
  x.translate(px, py);
  x.scale(size / 64, size / 64);
  x.fillStyle = color;
  MARK.forEach((d) => x.fill(new Path2D(d)));
  x.fillStyle = slit;
  x.fill(new Path2D(SLIT));
  x.restore();
}

export function fibres(x: CanvasRenderingContext2D, w: number, h: number, dark = false, count = 900) {
  for (let i = 0; i < count; i++) {
    const px = Math.random() * w;
    const py = Math.random() * h;
    const a = Math.random() * 6.3;
    const l = 0.03 + Math.random() * 0.09;
    x.strokeStyle = dark ? "rgba(255,255,255,.045)" : "rgba(40,50,40,.055)";
    x.lineWidth = 0.006;
    x.beginPath();
    x.moveTo(px, py);
    x.quadraticCurveTo(px + l * Math.cos(a), py + l * Math.sin(a), px + l * Math.cos(a + 0.8) * 1.4, py + l * Math.sin(a + 0.8) * 1.4);
    x.stroke();
  }
}

/** Banknote rosette: rings of a wave turned against each other. */
export function rosette(x: CanvasRenderingContext2D, cx: number, cy: number, r: number, n: number, color: string, width = 0.012) {
  x.strokeStyle = color;
  x.lineWidth = width;
  for (let k = 0; k < 14; k++) {
    x.beginPath();
    for (let i = 0; i <= 360; i++) {
      const a = (i / 360) * Math.PI * 2;
      const q = r * (0.66 + 0.33 * Math.sin(n * a + (k / 14) * Math.PI * 2) * (0.75 + 0.25 * Math.cos(3 * a)));
      x.lineTo(cx + q * Math.cos(a), cy + q * Math.sin(a));
    }
    x.stroke();
  }
}

/** The tint printed inside an envelope so nobody reads through it. */
export function security(x: CanvasRenderingContext2D, w: number, h: number, [ground, line]: readonly [string, string], n: number) {
  x.fillStyle = ground;
  x.fillRect(0, 0, w, h);
  x.strokeStyle = line;
  x.lineWidth = 0.022;
  const step = 0.17;
  for (const s of [1, -1]) {
    for (let y = -0.4; y < h + 0.4; y += step) {
      x.beginPath();
      for (let i = 0; i <= w; i += 0.03) x.lineTo(i, y + s * step * 0.95 * Math.sin(i * (n * 0.42 + 1.4)) * (0.7 + 0.3 * Math.sin(i * 1.7)));
      x.stroke();
    }
  }
}
