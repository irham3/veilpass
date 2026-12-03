import { readFile } from "node:fs/promises";
import { Barretenberg, UltraHonkVerifierBackend } from "@aztec/bb.js";
import { canonicalFieldHex, hashTextToFieldHex, u64ToFieldHex } from "@veilpass/shared";

// Pinned artifacts from the VeilPass release this starter targets (see proof/manifest.json).
const verificationKey = new Uint8Array(await readFile(new URL("../proof/veilpass_membership.vk", import.meta.url)));

const seconds = (iso) => Math.floor(Date.parse(iso) / 1_000);

// shortcut: one verification at a time, queued in memory. Upgrade to a worker pool if you expect load.
let queue = Promise.resolve();

async function verify(proofResult) {
  const input = proofResult.publicInputs;
  const [gateHash, originHash] = await Promise.all([
    hashTextToFieldHex(`veilpass:gate:${input.gateId}`),
    hashTextToFieldHex(`veilpass:origin:${input.origin}`),
  ]);
  // The order is fixed by the circuit.
  const publicInputs = [
    input.credentialCommitment, input.credentialRoot, gateHash, u64ToFieldHex(input.epoch), originHash,
    input.challengeHash, u64ToFieldHex(seconds(input.proofExpiresAt)), u64ToFieldHex(seconds(input.proofCreatedAt)),
    input.privateAppId, input.loginNullifier, input.revocationHash,
  ].map((value) => `0x${canonicalFieldHex(value)}`);
  const api = await Barretenberg.new();
  try {
    return await new UltraHonkVerifierBackend(api).verifyProof({ proof: Uint8Array.from(Buffer.from(proofResult.proof, "base64")), publicInputs, verificationKey });
  } finally {
    await api.destroy();
  }
}

/** Verifies the UltraHonk proof against the pinned key. Any failure means "not verified". */
export function verifyProof(proofResult) {
  const run = queue.then(() => verify(proofResult)).catch(() => false);
  queue = run.then(() => undefined);
  return run;
}
