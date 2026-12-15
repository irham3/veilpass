import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import express from "express";
import { verifyVeilPassProof } from "@veilpass/server";
import { proofResultSchema } from "@veilpass/shared";

import { assertRpcNetwork, getGatePolicy, network } from "./lib/policy.mjs";
import { createSession, readSession } from "./lib/session.mjs";
import { challengeStore, issueChallenge } from "./lib/store.mjs";
import { verifyProof } from "./lib/zk.mjs";

const { HOST_ORIGIN, LOGIN_ORIGIN, GATE_ID = "premium-holder", PORT = "3000", SESSION_HOURS = "12" } = process.env;
if (!HOST_ORIGIN) throw new Error("HOST_ORIGIN is required");
const sessionHours = Number(SESSION_HOURS);
if (!Number.isInteger(sessionHours) || sessionHours < 1 || sessionHours > 168) throw new Error("SESSION_HOURS must be a whole number from 1 to 168");
if (!LOGIN_ORIGIN) throw new Error("LOGIN_ORIGIN is required: the VeilPass login service for your network");
await assertRpcNetwork();

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "256kb" }));
const page = (await readFile(new URL("./public/index.html", import.meta.url), "utf8"))
  .replaceAll("__LOGIN_ORIGIN__", LOGIN_ORIGIN).replaceAll("__NETWORK__", network.label).replaceAll("__GATE_ID__", GATE_ID);
app.get("/", (_req, res) => res.type("html").send(page));
app.use(express.static(new URL("./public", import.meta.url).pathname));

const noStore = (res) => res.set("Cache-Control", "no-store");
// The SDK parses failures strictly: without requestId it reports SERVICE_UNAVAILABLE instead of the real code.
const fail = (res, status, error, requestId = randomUUID()) => noStore(res).status(status).json({ ok: false, error, requestId });

// State-changing routes accept only the exact configured origin; never derive it from the payload.
app.post("/api/*splat", (req, res, next) => (req.get("origin") === HOST_ORIGIN ? next() : fail(res, 403, "ORIGIN_MISMATCH")));

app.post("/api/challenges", async (req, res) => {
  if (req.body?.gateId !== GATE_ID) return fail(res, 400, "GATE_MISMATCH");
  noStore(res).status(201).json(await issueChallenge({ gateId: GATE_ID, origin: HOST_ORIGIN }));
});

app.post("/api/verify", async (req, res) => {
  const requestId = randomUUID();
  const parsed = proofResultSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "PROOF_INVALID", requestId);
  if (parsed.data.publicInputs.gateId !== GATE_ID) return fail(res, 400, "GATE_MISMATCH", requestId);

  let policy;
  try {
    policy = await getGatePolicy(GATE_ID);
  } catch (error) {
    console.error(JSON.stringify({ event: "gate_read_failed", requestId, reason: error.message }));
    return fail(res, 503, "SERVICE_UNAVAILABLE", requestId); // fail closed
  }

  const result = await verifyVeilPassProof({
    proofResult: parsed.data, expectedOrigin: HOST_ORIGIN, expectedGateId: GATE_ID,
    store: challengeStore, policy, verifyProof, requestId,
  });
  if (!result.ok) {
    console.error(JSON.stringify({ event: "verification_rejected", requestId, reason: result.error }));
    return noStore(res).status(result.error === "SERVICE_UNAVAILABLE" ? 503 : 400).json(result);
  }
  // The proof expiry only limits when the proof can be submitted. The session length is this host's choice.
  const expiresAtMs = Date.now() + sessionHours * 3_600_000;
  res.cookie("vp_session", createSession({ privateAppId: result.privateAppId, gateId: result.gateId, expiresAtMs }), {
    httpOnly: true, sameSite: "lax", secure: HOST_ORIGIN.startsWith("https:"), maxAge: Math.max(1_000, expiresAtMs - Date.now()),
  });
  noStore(res).json(result);
});

app.get("/api/session", (req, res) => {
  const cookie = /(?:^|;\s*)vp_session=([^;]+)/.exec(req.get("cookie") ?? "")?.[1];
  const session = readSession(cookie);
  noStore(res).json(session ? { ok: true, privateAppId: session.privateAppId, gateId: session.gateId } : { ok: false });
});

// Express would print the rejected request body, proof included, and answer with an HTML stack trace.
app.use((error, _req, res, next) => {
  if (res.headersSent) return next(error);
  const requestId = randomUUID();
  const badRequest = error.status >= 400 && error.status < 500;
  console.error(JSON.stringify({ event: "request_failed", requestId, reason: error.type ?? error.code ?? error.name }));
  fail(res, badRequest ? error.status : 503, badRequest ? "PROOF_INVALID" : "SERVICE_UNAVAILABLE", requestId);
});

app.listen(Number(PORT), () => console.log(`Host starter on ${HOST_ORIGIN} (Stellar ${network.label}, gate ${GATE_ID})`));
