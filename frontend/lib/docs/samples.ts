/** Values and code samples the documentation pages show. */
export const testnetContractId = "CBGNDYPG25DSITJO7Z3TS3NJKN3RNXVRIO765FKZJXPXLEFKH2N2TK5W";
export const testnetSourceAccount = "GDVP7QVOCQ4L4CDNXVWD53ATXGYDXTDOYVFPJ3UA5OTWJW7XGXSNFXRJ";
export const mainnetSourceAccount = "GAYXR72SH2U2BMFGZW62K6BIWFMIT7IVF2ZLNKAGAODO423FIWZPEF5C";
export const mainnetContractId = "CAQYVY4CGCM72FJTQEE3OWNQBZJYTJWBE4BWIOEMB64FY6CVWHOOJPVL";
export const install = `npm install @veilpass/sdk @veilpass/shared @veilpass/server`;
export const client = `import { VeilPass } from "@veilpass/sdk";

const veilpass = new VeilPass({
  // Stellar Testnet. A Mainnet gate has its own login origin.
  loginOrigin: "https://login-testnet.veilpass.dev",
});

const result = await veilpass.login({ gateId: "premium-holder" });
// result never contains the wallet address`;
export const server = `import { randomUUID } from "node:crypto";
import { verifyVeilPassProof } from "@veilpass/server";
// Your own files, not package exports. The host starter has a working version of each.
import { getGatePolicy } from "./lib/policy.mjs";
import { challengeStore } from "./lib/store.mjs";
import { verifyProof } from "./lib/zk.mjs";

// Call this from POST /api/verify with the parsed JSON body.
export async function verifyLogin(proofResult: unknown) {
  return verifyVeilPassProof({
    proofResult,
    expectedOrigin: "https://app.example",
    expectedGateId: "premium-holder",
    policy: await getGatePolicy("premium-holder"), // read from the gate on the same Stellar network as the login origin
    store: challengeStore,
    verifyProof,
    requestId: randomUUID(),
  });
}`;
export const policyReader = `import { Account, Contract, TransactionBuilder, nativeToScVal, rpc, scValToNative } from "@stellar/stellar-sdk";
import { resolveStellarNetwork, type GatePolicy } from "@veilpass/server";

// Testnet values. The Mainnet ones are on the Testnet and Mainnet page.
const network = resolveStellarNetwork("TESTNET");
const contract = new Contract("${testnetContractId}");
const sourceAccount = "${testnetSourceAccount}";
const server = new rpc.Server(network.rpcUrl);

export async function getGatePolicy(gateId: string): Promise<GatePolicy> {
  const { passphrase } = await server.getNetwork();
  if (passphrase !== network.passphrase) throw new Error("The RPC serves another Stellar network");
  const transaction = new TransactionBuilder(new Account(sourceAccount, "0"), { fee: "100", networkPassphrase: network.passphrase })
    .addOperation(contract.call("get_gate", nativeToScVal(gateId)))
    .setTimeout(30)
    .build();
  // A simulation only: nothing is signed or sent, and it costs nothing.
  const simulation = await server.simulateTransaction(transaction);
  if (!rpc.Api.isSimulationSuccess(simulation) || !simulation.result) throw new Error("Gate read failed");
  const gate = scValToNative(simulation.result.retval) as { owner: string; epoch: number; credential_root: Uint8Array };
  return { active: true, epoch: gate.epoch, owner: gate.owner, credentialRoot: Buffer.from(gate.credential_root).toString("hex") };
}`;
export const proofVerifier = `import { readFile } from "node:fs/promises";
import { BackendType, Barretenberg, UltraHonkVerifierBackend } from "@aztec/bb.js";
import { canonicalFieldHex, hashTextToFieldHex, u64ToFieldHex, type ProofResult } from "@veilpass/shared";

const verificationKey = new Uint8Array(await readFile("proof/veilpass_membership.vk"));
// The two fixed points of the public setup that a check needs. The library refuses any other g2Point.
const g1Generator = new Uint8Array(64);
g1Generator[31] = 1;
g1Generator[63] = 2;
const g2Point = new Uint8Array(Buffer.from("0118c4d5b837bcc2bc89b5b398b5974e9f5944073b32078b7e231fec938883b0260e01b251f6f1c7e7ff4e580791dee8ea51d87a358e038b4efe30fac09383c122febda3c0c0632a56475b4214e5615e11e6dd3f96e6cea2854a87d4dacc5e5504fc6369f7110fe3d25156c1bb9a72859cf2a04641f99ba4ee413c80da6a5fe4", "hex"));
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1_000);

export async function verifyProof(proofResult: ProofResult): Promise<boolean> {
  const input = proofResult.publicInputs;
  const publicInputs = [
    input.credentialRoot,
    await hashTextToFieldHex("veilpass:gate:" + input.gateId),
    u64ToFieldHex(input.epoch),
    await hashTextToFieldHex("veilpass:origin:" + input.origin),
    input.challengeHash,
    u64ToFieldHex(seconds(input.proofExpiresAt)),
    u64ToFieldHex(seconds(input.proofCreatedAt)),
    input.privateAppId,
    input.loginNullifier,
  ].map((value) => "0x" + canonicalFieldHex(value));
  const proof = Uint8Array.from(Buffer.from(proofResult.proof, "base64"));
  const api = await Barretenberg.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: g1Generator, numPoints: 1, g2Point });
    return await new UltraHonkVerifierBackend(api).verifyProof({ proof, publicInputs, verificationKey });
  } catch {
    return false; // an unreadable proof
  } finally {
    await api.destroy();
  }
}`;
export const runStarter = `git clone https://github.com/irham3/veilpass.git
cd veilpass/frontend/examples/host-starter
cp .env.example .env
echo "SESSION_SECRET=$(openssl rand -hex 32)" >> .env
docker compose up -d --wait
npm install
npm run db:init
npm start`;
export const loginButton = `import { VeilPass, VeilPassError } from "@veilpass/sdk";

const veilpass = new VeilPass({ loginOrigin: "https://login-testnet.veilpass.dev" });

// Call login() straight from the click, or the browser blocks the window.
document.querySelector("#login").addEventListener("click", async () => {
  try {
    await veilpass.login({ gateId: "premium-holder" });
    location.reload(); // your server has set its session cookie
  } catch (error) {
    showMessage(error instanceof VeilPassError ? error.code : "UNKNOWN"); // your own UI copy
  }
});`;
export const hostRoutes = `import { randomUUID } from "node:crypto";
import express from "express";
import { verifyVeilPassProof } from "@veilpass/server";
import { proofResultSchema } from "@veilpass/shared";
import { getGatePolicy } from "./lib/policy.mjs";
import { createSession } from "./lib/session.mjs";
import { challengeStore, issueChallenge } from "./lib/store.mjs";
import { verifyProof } from "./lib/zk.mjs";

const origin = "https://app.example"; // the exact origin of your site
const gateId = "premium-holder";
const sessionMs = 12 * 3_600_000; // your choice, not the proof expiry

const app = express();
app.use(express.json({ limit: "256kb" }));

const send = (res, status, body) => res.status(status).set("Cache-Control", "no-store").json(body);
// Without requestId the SDK reports SERVICE_UNAVAILABLE instead of your code.
const fail = (res, status, error) => send(res, status, { ok: false, error, requestId: randomUUID() });

// Only your own pages may call the POST routes. Put your rate limit here too.
app.post("/api/*splat", (req, res, next) =>
  req.get("origin") === origin ? next() : fail(res, 403, "ORIGIN_MISMATCH"));

app.post("/api/challenges", async (req, res) => {
  if (req.body?.gateId !== gateId) return fail(res, 400, "GATE_MISMATCH");
  send(res, 201, await issueChallenge({ gateId, origin }));
});

app.post("/api/verify", async (req, res) => {
  const parsed = proofResultSchema.safeParse(req.body);
  if (!parsed.success) return fail(res, 400, "PROOF_INVALID");

  const policy = await getGatePolicy(gateId); // throws when the chain cannot be read
  const result = await verifyVeilPassProof({
    proofResult: parsed.data, expectedOrigin: origin, expectedGateId: gateId,
    policy, store: challengeStore, verifyProof, requestId: randomUUID(),
  });
  if (!result.ok) {
    const status = { SERVICE_UNAVAILABLE: 503, ORIGIN_MISMATCH: 403 }[result.error] ?? 400;
    return send(res, status, result);
  }

  const session = createSession({ privateAppId: result.privateAppId, gateId, expiresAtMs: Date.now() + sessionMs });
  res.cookie("__Host-vp_session", session, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: sessionMs });
  send(res, 200, result);
});

// Never print the request body: it can contain a proof.
app.use((error, _req, res, _next) => {
  const badRequest = error.status >= 400 && error.status < 500;
  fail(res, badRequest ? error.status : 503, badRequest ? "PROOF_INVALID" : "SERVICE_UNAVAILABLE");
});

app.listen(3000);`;
export const storeCode = `import { createHash, randomBytes, randomUUID } from "node:crypto";
import postgres from "postgres";
import { hashBytesToFieldHex } from "@veilpass/shared";

const sql = postgres(process.env.DATABASE_URL);

export async function issueChallenge({ gateId, origin }) {
  const challenge = randomBytes(32);
  const challengeId = randomUUID();
  const expiresAt = new Date(Date.now() + 5 * 60_000);
  await sql\`insert into login_challenges (id, challenge_digest, gate_id, origin, expires_at)
            values (\${challengeId}, \${await hashBytesToFieldHex(challenge)}, \${gateId}, \${origin}, \${expiresAt})\`;
  return { challengeId, challenge: challenge.toString("base64url"), gateId, origin, expiresAt: expiresAt.toISOString() };
}

function reject(row, input) {
  if (!row) return "PROOF_INVALID";
  if (row.spent_at) return "CHALLENGE_SPENT";
  if (row.expires_at.getTime() <= Date.now()) return "CHALLENGE_EXPIRED";
  // Written so that an unreadable date is refused as well.
  if (!(Date.parse(input.proofExpiresAt) <= row.expires_at.getTime())) return "PROOF_INVALID";
  if (row.origin !== input.origin) return "ORIGIN_MISMATCH";
  if (row.gate_id !== input.gateId) return "GATE_MISMATCH";
  return row.challenge_digest === input.challengeHash ? null : "PROOF_INVALID";
}

export const challengeStore = {
  // One transaction: the row lock and the unique nullifier stop two requests from using one proof.
  consume: (input) => sql.begin(async (tx) => {
    const [row] = await tx\`select * from login_challenges where id = \${input.challengeId} for update\`;
    const error = reject(row, input);
    if (error) return { ok: false, error };
    const digest = createHash("sha256").update(input.loginNullifier).digest("hex");
    const added = await tx\`insert into login_nullifiers (digest) values (\${digest})
                           on conflict do nothing returning digest\`;
    if (added.length === 0) return { ok: false, error: "CHALLENGE_SPENT" };
    await tx\`update login_challenges set spent_at = now() where id = \${input.challengeId}\`;
    return { ok: true };
  }),
};`;
export const sessionCode = `import { createHmac, timingSafeEqual } from "node:crypto";

// An empty or short key would let anyone sign a session. Make one with: openssl rand -hex 32
const secret = process.env.SESSION_SECRET ?? "";
if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
const sign = (payload) => createHmac("sha256", secret).update(payload).digest("base64url");

export function createSession(session) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return payload + "." + sign(payload);
}

export function readSession(cookie) {
  const [payload, signature] = (cookie ?? "").split(".");
  if (!payload || !signature) return null;
  const expected = Buffer.from(sign(payload));
  const supplied = Buffer.from(signature);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  const session = JSON.parse(Buffer.from(payload, "base64url").toString());
  return session.expiresAtMs > Date.now() ? session : null;
}`;
