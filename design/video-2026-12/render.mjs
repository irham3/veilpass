// node render.mjs out.mp4 [fps]: pages share the frames, each encodes its part, then the parts and the mix become one file.
import { createRequire } from "node:module";
import { spawn, execFileSync as run } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, writeFileSync } from "node:fs";
const { chromium } = createRequire(new URL("../../frontend/package.json", import.meta.url))("playwright");
const [out = "preview.mp4", rate = "60"] = process.argv.slice(2);
const FPS = +rate, N = 4; mkdirSync("tmp/parts", { recursive: true });
const b = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal", "--enable-gpu", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"] });
const started = Date.now();
const parts = await Promise.all(Array.from({ length: N }, async (_, k) => {
  const c = await b.newContext({ viewport: { width: 1920, height: 1080 } }), p = await c.newPage();
  p.on("pageerror", (e) => { console.log("ERR", e.message); process.exit(1); });
  await p.goto(new URL("film/index.html", import.meta.url).href); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const F = Math.round((await p.evaluate(() => window.T.end)) * FPS), from = Math.floor((F * k) / N), to = Math.floor((F * (k + 1)) / N), file = `tmp/parts/${k}.mp4`;
  await p.evaluate(() => window.show(0));
  if (!k) { writeFileSync("cues.json", JSON.stringify(await p.evaluate(() => window.CUES))); console.log(F, "frames"); }
  const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", rate, "-i", "-", "-vf", "scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-color_range", "tv", file], { stdio: ["pipe", "inherit", "inherit"] });
  for (let i = from; i < to; i++) { await p.evaluate((t) => window.show(t), i / FPS); if (!ff.stdin.write(await p.screenshot({ type: "jpeg", quality: 96 }))) await once(ff.stdin, "drain"); }
  ff.stdin.end(); const [code] = await once(ff, "close"); if (code) throw new Error("ffmpeg " + code); return file;
}));
await b.close();
console.log("frames done in", Math.round((Date.now() - started) / 1000), "s");
run("python3", ["post.py", "mix"], { stdio: "inherit" });
writeFileSync("tmp/parts/list.txt", parts.map((f) => `file '${f.split("/").pop()}'`).join("\n"));
run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", "tmp/parts/list.txt", "-i", "stems/mix.wav", "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", out]);
console.log(out);
