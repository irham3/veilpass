// node look.mjs out.png 0 1.2 3 ... -> one sheet of frames
import { createRequire } from "node:module";
import { writeFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { chromium } = createRequire(new URL("../../frontend/package.json", import.meta.url))("playwright");
const [out, ...wants] = process.argv.slice(2);
const dir = out.replace(/\.png$/, "-frames"); mkdirSync(dir, { recursive: true });
const b = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu"] });
const N = Math.min(3, wants.length);
const files = [];
await Promise.all(Array.from({ length: N }, async (_, k) => {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  p.on("pageerror", (e) => console.log("ERR", e.message));
  await p.goto(new URL("film/index.html", import.meta.url).href); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  for (let i = k; i < wants.length; i += N) {
    await p.evaluate((t) => window.show(t), +wants[i]);
    files[i] = `${dir}/${String(i).padStart(3, "0")}.png`;
    await p.screenshot({ path: files[i] });
  }
}));
await b.close();
const cols = wants.length > 4 ? 3 : Math.min(2, wants.length);
execFileSync("ffmpeg", ["-y", "-v", "error", "-i", `${dir}/%03d.png`, "-vf", `scale=960:-1,tile=${cols}x${Math.ceil(wants.length / cols)}:padding=8`, "-frames:v", "1", out]);
