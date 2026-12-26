// node build.mjs -> film/index.html, one file with the product's own styles, fonts and ticket code.
import { createRequire } from "node:module";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
const here = new URL(".", import.meta.url).pathname;
const front = new URL("../../frontend/", import.meta.url).pathname;
const esbuild = createRequire(front + "package.json")("esbuild");
const face = (family, weight, file, extra = "") => `@font-face{font-family:"${family}";font-weight:${weight};${extra}src:url(data:font/woff2;base64,${readFileSync(`${front}app/fonts/${file}-normal.woff2`).toString("base64")}) format("woff2")}`;
// The site's stylesheet as it is, without the two imports and the Tailwind theme block a plain page can't read.
const site = readFileSync(front + "app/globals.css", "utf8").replace(/^@import .*$/gm, "").replace(/@theme inline \{[\s\S]*?\n\}/, "");
const css = [
  face("Archivo", "100 900", "archivo-latin-standard", "font-stretch:62% 125%;"),
  face("Plex", 400, "ibm-plex-sans-latin-400"), face("Plex", 600, "ibm-plex-sans-latin-600"), face("Plex Mono", 500, "ibm-plex-mono-latin-500"),
  ':root{--font-archivo:"Archivo";--font-plex-sans:"Plex";--font-plex-mono:"Plex Mono";--font-head:"Archivo";--font-sans:"Plex";--font-mono:"Plex Mono"}',
  site, readFileSync(here + "film/src/film.css", "utf8"),
].join("\n");
const read = (name, empty) => existsSync(here + name) ? JSON.parse(readFileSync(here + name)) : empty;
const out = await esbuild.build({
  entryPoints: [here + "film/src/main.ts"], bundle: true, minify: true, write: false, format: "iife", logLevel: "warning",
  alias: { "@": front.slice(0, -1) }, nodePaths: [front + "node_modules"],
  define: { TIMING: JSON.stringify(read("timing.json", {})), WORDS: JSON.stringify(read("words.json", {})) },
});
const js = out.outputFiles[0].text.replace(/<\/script/g, "<\\/script");
writeFileSync(here + "film/index.html", `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>VeilPass film</title><style>${css}</style></head><body>${readFileSync(here + "film/src/body.html", "utf8")}<script>${js}</script></body></html>`);
console.log("built", Math.round(js.length / 1024), "KB js");
