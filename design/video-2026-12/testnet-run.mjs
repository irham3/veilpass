// One real Testnet run for beats d1 to d3: enroll once, App A, App B, App A again.
// A throwaway software signer answers in place of the Varial extension, over the same message protocol.
// Its key stays in memory and is never written. Everything after the signature is the live service.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
const require = createRequire(new URL("../../frontend/package.json", import.meta.url));
const { chromium } = require("@playwright/test");
const { Keypair } = require("@stellar/stellar-sdk");

const OUT = "shots"; mkdirSync(OUT, { recursive: true });
const PASS = "Test SDF Network ; September 2015";
const LOGIN = "https://login-testnet.veilpass.dev", A = "https://app-a-testnet.veilpass.dev", B = "https://app-b-testnet.veilpass.dev";
const key = Keypair.random(), wallet = key.publicKey(), short = `${wallet.slice(0, 6)}…${wallet.slice(-6)}`;
const t0 = Date.now(), log = [];
const note = (what, extra = {}) => { const row = { s: +((Date.now() - t0) / 1000).toFixed(1), what, ...extra }; log.push(row); console.log(JSON.stringify(row)); };

const fund = await fetch(`https://friendbot.stellar.org/?addr=${wallet}`);
if (!fund.ok) throw new Error(`Friendbot ${fund.status}`);
note("test wallet funded", { wallet: short });

const browser = await chromium.launch({ channel: "chrome" });
const context = await browser.newContext({ viewport: { width: 1440, height: 810 }, deviceScaleFactor: 2, colorScheme: "light", reducedMotion: "reduce" });
await context.exposeFunction("signForTestWallet", (message) => { note("message signed", { firstLine: message.split("\n")[0] }); return key.signMessage(message).toString("base64"); });
await context.addInitScript(({ wallet, PASS, LOGIN }) => {
  if (location.origin !== LOGIN) return;
  Object.defineProperty(window, "freighter", { configurable: true, value: true });
  window.addEventListener("message", async (event) => {
    const r = event.data;
    if (r?.source !== "FREIGHTER_EXTERNAL_MSG_REQUEST") return;
    const answer = r.type === "REQUEST_ACCESS" ? { publicKey: wallet }
      : r.type === "REQUEST_NETWORK_DETAILS" ? { networkDetails: { network: "TESTNET", networkPassphrase: PASS } }
      : r.type === "REQUEST_ALLOWED_STATUS" ? { isAllowed: true }
      : r.type === "SUBMIT_BLOB" ? { signedBlob: await window.signForTestWallet(r.blob), signerAddress: wallet } : {};
    window.postMessage({ source: "FREIGHTER_EXTERNAL_MSG_RESPONSE", messagedId: r.messageId, ...answer }, location.origin);
  });
}, { wallet, PASS, LOGIN });

const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const seen = []; // everything the two apps' own servers were sent
context.on("request", (r) => { if (r.method() !== "GET" && [A, B].some((o) => r.url().startsWith(o))) seen.push({ url: r.url(), body: r.postData() ?? "" }); });

async function login(page, name) {
  await page.getByRole("button", { name: "Log in with VeilPass" }).waitFor();
  await page.waitForTimeout(600); await shot(page, `${name}-out`);
  const [popup] = await Promise.all([context.waitForEvent("page"), page.getByRole("button", { name: "Log in with VeilPass" }).click()]);
  await popup.waitForLoadState(); const start = Date.now();
  const prove = popup.locator("button.btn.dark:not([disabled])").first();
  await prove.waitFor({ timeout: 45_000 });
  note(`${name}: VeilPass window ready`, { button: await prove.innerText(), size: popup.viewportSize() });
  await popup.waitForTimeout(500); await shot(popup, `${name}-popup`); await shot(page, `${name}-wait`);
  await prove.click(); await popup.waitForTimeout(350); await shot(popup, `${name}-prove`).catch(() => note("prove shot missed"));
  await page.getByTestId("private-id").waitFor({ timeout: 100_000 });
  const id = await page.getByTestId("private-id").innerText();
  note(`${name}: signed in`, { id, loginSeconds: +((Date.now() - start) / 1000).toFixed(1) });
  await page.waitForTimeout(900); await shot(page, `${name}-in`);
  return id;
}

try {
  const enroll = await context.newPage();
  await enroll.goto(`${LOGIN}/dashboard/enroll`); await enroll.getByRole("checkbox").check(); await shot(enroll, "enroll-ready");
  await enroll.getByRole("button", { name: /Connect Varial and enroll/ }).click();
  await Promise.race([enroll.getByRole("heading", { name: "You are enrolled" }).waitFor({ timeout: 100_000 }),
    enroll.getByRole("alert").filter({ hasText: "could not continue" }).waitFor({ timeout: 100_000 }).then(async () => { throw new Error(await enroll.getByRole("alert").first().innerText()); })]);
  note("enrolled"); await enroll.waitForTimeout(700); await shot(enroll, "enroll-done"); await enroll.close();

  const page = await context.newPage();
  await page.goto(A); const a1 = await login(page, "a1");
  await page.goto(B); const b = await login(page, "b");
  await page.goto(A); await page.getByRole("button", { name: "Sign out" }).click(); const a2 = await login(page, "a2");
  const sent = JSON.stringify(seen);
  const result = { date: new Date().toISOString(), wallet: short, appA: a1, appB: b, appAagain: a2, sameOnReturn: a1 === a2, differ: a1 !== b, requestsToApps: seen.length, walletSeenByApps: sent.includes(wallet), log };
  writeFileSync("testnet-run.json", JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ ...result, log: undefined }));
} catch (error) {
  for (const [i, p] of context.pages().entries()) await shot(p, `fail-${i}`).catch(() => {});
  console.error("FAILED", error.message); process.exitCode = 1;
} finally { await browser.close(); }
