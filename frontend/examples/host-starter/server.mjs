import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import express from "express";
import { verifyVeilPassProof } from "@veilpass/server";
import { proofResultSchema } from "@veilpass/shared";

import { config } from "./lib/env.mjs";
import { assertRpcNetwork, getGatePolicy, network } from "./lib/policy.mjs";
import { createSession, readSession } from "./lib/session.mjs";
import { verifyFailureStatus } from "./lib/status.mjs";
import { challengeStore, issueChallenge } from "./lib/store.mjs";
import { verifyProof } from "./lib/zk.mjs";

const { hostOrigin, loginOrigin, gateId, port, sessionHours } = config;
await assertRpcNetwork();

const app = express();
app.disable("x-powered-by");
app.use((_req, res, next) => {
  res.set({ "Content-Security-Policy": "frame-ancestors 'none'", "X-Content-Type-Options": "nosniff" });
  next();
});
app.use(express.json({ limit: "256kb" }));
const page = (await readFile(new URL("./public/index.html", import.meta.url), "utf8"))
  .replaceAll("__LOGIN_ORIGIN__", loginOrigin).replaceAll("__NETWORK__", network.label).replaceAll("__GATE_ID__", gateId);
app.get("/", (_req, res) => res.type("html").send(page));
app.use(express.static(new URL("./public", import.meta.url).pathname));

const noStore = (res) => res.set("Cache-Control", "no-store");
// The SDK parses failures strictly: without requestId it reports SERVICE_UNAVAILABLE instead of the real code.
const fail = (res, status, error, requestId = randomUUID()) => noStore(res).status(status).json({ ok: false, error, requestId });
// Browsers accept a `__Host-` cookie only with Secure, Path=/ and no Domain. Plain HTTP on localhost keeps the plain name.
const secureCookie = hostOrigin.startsWith("https:");
const SESSION_COOKIE = secureCookie ? "__Host-vp_session" : "vp_session";
const cookieOptions = { httpOnly: true, sameSite: "lax", secure: secureCookie, path: "/" };

// State-changing routes accept only the exact configured origin; never derive it from the payload.
const requireHostOrigin = (req, res, next) => (req.get("origin") === hostOrigin ? next() : fail(res, 403, "ORIGIN_MISMATCH"));
app.post("/api/*splat", requireHostOrigin);
app.delete("/api/*splat", requireHostOrigin);

app.post("/api/challenges", async (req, res) => {
  if (req.body?.gateId !== gateId) return fail(res, 400, "GATE_MISMATCH");
  noStore(res).status(201).json(await issueChallenge({ gateId, origin: hostOrigin }));
});

app.post("/api/verify", async (req, res) => {
  const requestId = randomUUID();
  const parsed = proofResultSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "PROOF_INVALID", requestId);
  if (parsed.data.publicInputs.gateId !== gateId) return fail(res, 400, "GATE_MISMATCH", requestId);

  let policy;
  try {
    policy = await getGatePolicy(gateId);
  } catch (error) {
    console.error(JSON.stringify({ event: "gate_read_failed", requestId, reason: error.message }));
    return fail(res, 503, "SERVICE_UNAVAILABLE", requestId); // fail closed
  }

  const result = await verifyVeilPassProof({
    proofResult: parsed.data, expectedOrigin: hostOrigin, expectedGateId: gateId,
    store: challengeStore, policy, verifyProof, requestId,
  });
  if (!result.ok) {
    console.error(JSON.stringify({ event: "verification_rejected", requestId, reason: result.error }));
    return noStore(res).status(verifyFailureStatus(result.error)).json(result);
  }
  // The proof expiry only limits when the proof can be submitted. The session length is this host's choice.
  const expiresAtMs = Date.now() + sessionHours * 3_600_000;
  res.cookie(SESSION_COOKIE, createSession({ privateAppId: result.privateAppId, gateId: result.gateId, expiresAtMs }), {
    ...cookieOptions, maxAge: Math.max(1_000, expiresAtMs - Date.now()),
  });
  noStore(res).json(result);
});

app.get("/api/session", (req, res) => {
  const cookie = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(req.get("cookie") ?? "")?.[1];
  const session = readSession(cookie);
  // A session made for another gate stops working when GATE_ID changes.
  if (session?.gateId !== gateId) return noStore(res).status(401).json({ authenticated: false });
  noStore(res).json({ authenticated: true, privateAppId: session.privateAppId, gateId: session.gateId });
});

// Logout. The cookie is HttpOnly, so only the server can clear it. A copied cookie still works until it expires.
app.delete("/api/session", (_req, res) => {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
  noStore(res).status(204).end();
});

// Express would print the rejected request body, proof included, and answer with an HTML stack trace.
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const requestId = randomUUID();
  const badRequest = error.status >= 400 && error.status < 500;
  console.error(JSON.stringify({ event: "request_failed", requestId, reason: error.type ?? error.code ?? error.name }));
  fail(res, badRequest ? error.status : 503, badRequest ? "PROOF_INVALID" : "SERVICE_UNAVAILABLE", requestId);
});

app.listen(port, () => console.log(`Host starter on ${hostOrigin} (Stellar ${network.label}, gate ${gateId})`));
