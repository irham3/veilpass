import { readFile } from "node:fs/promises";
import { Barretenberg, UltraHonkVerifierBackend } from "@aztec/bb.js";
import { canonicalFieldHex, hashTextToFieldHex, u64ToFieldHex } from "@veilpass/shared";
import { config } from "./env.mjs";

// Pinned artifacts from the VeilPass release this starter targets (see proof/manifest.json).
const verificationKey = new Uint8Array(await readFile(new URL("../proof/veilpass_membership.vk", import.meta.url)));

const seconds = (iso) => Math.floor(Date.parse(iso) / 1_000);

// One verification at a time. At most MAX_QUEUED proofs run or wait; the next caller gets an error that the
// verifier turns into 503, so a flood cannot build an unbounded backlog of memory and pending requests.
// Upgrade to a worker pool if you expect load.
const MAX_QUEUED = Number.parseInt(process.env.VERIFY_QUEUE_MAX ?? "8", 10);
const VERIFY_TIMEOUT_MS = Number.parseInt(process.env.VERIFY_TIMEOUT_MS ?? "30000", 10);
let queue = Promise.resolve();
let waiting = 0;

async function verify(proofResult) {
  const input = proofResult.publicInputs;
  const [gateHash, originHash] = await Promise.all([
    hashTextToFieldHex(`veilpass:gate:${input.gateId}`),
    hashTextToFieldHex(`veilpass:origin:${input.origin}`),
  ]);
  // The order is fixed by the circuit.
  const publicInputs = [
    input.credentialRoot, gateHash, u64ToFieldHex(input.epoch), originHash,
    input.challengeHash, u64ToFieldHex(seconds(input.proofExpiresAt)), u64ToFieldHex(seconds(input.proofCreatedAt)),
    input.privateAppId, input.loginNullifier,
  ].map((value) => `0x${canonicalFieldHex(value)}`);
  const api = await Barretenberg.new({ crsPath: config.crsPath });
  try {
    return await new UltraHonkVerifierBackend(api).verifyProof({ proof: Uint8Array.from(Buffer.from(proofResult.proof, "base64")), publicInputs, verificationKey });
  } finally {
    await api.destroy();
  }
}

/**
 * Verifies the UltraHonk proof against the pinned key. A rejected or unreadable proof resolves false.
 * A full queue or a timeout rejects, which the verifier answers with SERVICE_UNAVAILABLE.
 */
export function verifyProof(proofResult) {
  if (waiting >= MAX_QUEUED) return Promise.reject(new Error("verifier_busy"));
  waiting += 1;
  const checked = () => verify(proofResult).catch((error) => {
    // Class name only. The message or the proof could carry sensitive input.
    console.error(JSON.stringify({ event: "proof_verification_failed", reason: error instanceof Error ? error.name : "unknown" }));
    return false;
  });
  const run = queue.then(() => withTimeout(checked(), VERIFY_TIMEOUT_MS)).finally(() => { waiting -= 1; });
  queue = run.then(() => undefined, () => undefined);
  return run;
}

// A timed-out verify keeps running until it destroys its Barretenberg instance, so two may overlap briefly.
function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("verifier_timeout")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
