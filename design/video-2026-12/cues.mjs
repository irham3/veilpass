// node cues.mjs: writes cues.json from the built film, so the sound can be mixed without rendering frames.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const { chromium } = createRequire(new URL("../../frontend/package.json", import.meta.url))("playwright");
const b = await chromium.launch({ channel: "chrome", args: ["--use-angle=metal"] }), p = await b.newPage();
await p.goto(new URL("film/index.html", import.meta.url).href); await p.waitForFunction(() => window.ready); await p.evaluate(() => window.show(0));
const cues = await p.evaluate(() => window.CUES); writeFileSync("cues.json", JSON.stringify(cues)); console.log(cues.length, "cues"); await b.close();
