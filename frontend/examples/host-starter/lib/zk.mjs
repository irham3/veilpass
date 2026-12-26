import { readFile } from "node:fs/promises";
import { BackendType, Barretenberg, UltraHonkVerifierBackend } from "@aztec/bb.js";
import { canonicalFieldHex, hashTextToFieldHex, u64ToFieldHex } from "@veilpass/shared";
import { config } from "./env.mjs";
import { createVerifyQueue } from "./verify-queue.mjs";

// Pinned artifacts from the VeilPass release this starter targets (see proof/manifest.json).
const verificationKey = new Uint8Array(await readFile(new URL("../proof/veilpass_membership.vk", import.meta.url)));

// Checking a proof needs only two fixed points of the public setup, so there is no download and no cache folder.
// The library refuses any other g2Point.
const g1Generator = new Uint8Array(64);
g1Generator[31] = 1;
g1Generator[63] = 2;
const g2Point = new Uint8Array(Buffer.from("0118c4d5b837bcc2bc89b5b398b5974e9f5944073b32078b7e231fec938883b0260e01b251f6f1c7e7ff4e580791dee8ea51d87a358e038b4efe30fac09383c122febda3c0c0632a56475b4214e5615e11e6dd3f96e6cea2854a87d4dacc5e5504fc6369f7110fe3d25156c1bb9a72859cf2a04641f99ba4ee413c80da6a5fe4", "hex"));

const seconds = (iso) => Math.floor(Date.parse(iso) / 1_000);

// One verification at a time, capped and timed out (see verify-queue.mjs). Use a worker pool if you expect load.
const enqueue = createVerifyQueue({ maxQueued: config.verifyQueueMax, timeoutMs: config.verifyTimeoutMs });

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
  const api = await Barretenberg.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: g1Generator, numPoints: 1, g2Point });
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
  return enqueue(() => verify(proofResult).catch((error) => {
    // Class name only. The message or the proof could carry sensitive input.
    console.error(JSON.stringify({ event: "proof_verification_failed", reason: error instanceof Error ? error.name : "unknown" }));
    return false;
  }));
}
