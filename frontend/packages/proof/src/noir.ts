"use client";

import { Noir } from "@noir-lang/noir_js";
import { Barretenberg, UltraHonkBackend } from "@aztec/bb.js";
import { del, get, set } from "idb-keyval";

import type { StoredCredential } from "../../credential/src/schema";
import {
  base64urlToBytes,
  canonicalFieldHex,
  fieldHexFromBytes,
  fieldHexToNoir,
  hashBytesToFieldHex,
  hashTextToFieldHex,
  u64ToFieldHex,
} from "../../shared/src/field";
import { SRS_POINTS } from "./srs";
import { proofResultSchema, type ChallengeResponse, type ProofResult, type PublicInputs } from "../../shared/src/contracts";

type CompiledCircuit = { bytecode: string };

/** ASCII "veilpass-nullifier", the same constant as NULLIFIER_DOMAIN in main.nr. */
const NULLIFIER_DOMAIN = "7665696c706173732d6e756c6c6966696572".padStart(64, "0");
/** ASCII "veilpass-app-id", the same constant as APP_ID_DOMAIN in main.nr. */
const APP_ID_DOMAIN = "7665696c706173732d6170702d6964".padStart(64, "0");
/** ASCII "veilpass-commitment", the same constant as COMMITMENT_DOMAIN in main.nr. */
const COMMITMENT_DOMAIN = "7665696c706173732d636f6d6d69746d656e74".padStart(64, "0");
/** A host sets the challenge expiry, and hosts issue challenges for 5 minutes. The rest is clock skew. */
const MAX_CHALLENGE_LIFETIME_MS = 10 * 60_000;

let circuitPromise: Promise<CompiledCircuit> | undefined;

// "no-cache" revalidates by ETag. A circuit cached before a release would not match the new public inputs.
async function loadCircuit(): Promise<CompiledCircuit> {
  circuitPromise ??= fetch("/proof/veilpass_membership.json", { cache: "no-cache" })
    .then(async (response) => {
      if (!response.ok) throw new Error("The pinned VeilPass circuit artifact is unavailable");
      return response.json() as Promise<CompiledCircuit>;
    });
  return circuitPromise;
}

/**
 * bb.js keeps its setup data in this browser under "g1Data", 64 bytes per point. It refuses a stored copy larger
 * than the size it is asked for, and earlier VeilPass releases stored a larger one. A shorter prefix is the same data.
 * A copy that can't be read would stop every login, so it goes and bb.js downloads it again.
 */
async function repairStoredSetupData(): Promise<void> {
  const stored = await get<Uint8Array>("g1Data");
  if (stored && stored.length > SRS_POINTS * 64) await set("g1Data", stored.slice(0, SRS_POINTS * 64));
}

async function newEngine(): Promise<Barretenberg> {
  // Without any storage the delete fails too, and bb.js reports the problem itself.
  await repairStoredSetupData().catch(() => del("g1Data")).catch(() => undefined);
  return Barretenberg.new({ srsSize: SRS_POINTS });
}

let warmEngine: Promise<Barretenberg> | undefined;

/**
 * Loads the circuit and the proving engine before they are needed. The first load in a browser downloads the
 * engine's public setup data, which takes far longer than the proof. A failure here is dropped, because
 * proveMembership then loads them itself and reports the problem.
 */
export function warmProver(): void {
  loadCircuit().catch(() => { circuitPromise = undefined; });
  if (warmEngine) return;
  warmEngine = newEngine();
  warmEngine.catch(() => { warmEngine = undefined; });
}

/** Hands over the warm engine once, because each proof destroys the engine it used. */
function takeEngine(): Promise<Barretenberg> {
  const engine = warmEngine ?? newEngine();
  warmEngine = undefined;
  return engine;
}

function fieldBytes(value: string): Uint8Array {
  return Uint8Array.from(canonicalFieldHex(value).match(/.{2}/g)!.map((part) => Number.parseInt(part, 16)));
}

function base64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function seconds(isoTime: string): number {
  const milliseconds = Date.parse(isoTime);
  if (!Number.isFinite(milliseconds) || milliseconds < 0) throw new Error("Invalid credential timestamp");
  return Math.floor(milliseconds / 1_000);
}

type Poseidon2Api = Pick<Barretenberg, "poseidon2Hash">;

async function poseidon2Hash(api: Poseidon2Api, inputs: string[]): Promise<string> {
  const result = await api.poseidon2Hash({ inputs: inputs.map(fieldBytes) });
  return fieldHexFromBytes(result.hash);
}

/** Must match private_app_id_for in main.nr. Poseidon2, because a Pedersen ID links one holder across origins. */
export function privateAppIdFor(api: Poseidon2Api, subjectSecret: string, gateIdHash: string, originHash: string): Promise<string> {
  return poseidon2Hash(api, [APP_ID_DOMAIN, subjectSecret, gateIdHash, originHash]);
}

/** Must match login_nullifier_for in main.nr. */
export function loginNullifierFor(api: Poseidon2Api, subjectSecret: string, challengeHash: string, originHash: string): Promise<string> {
  return poseidon2Hash(api, [NULLIFIER_DOMAIN, subjectSecret, challengeHash, originHash]);
}

/** Must match credential_commitment_for in main.nr. */
export function credentialCommitmentFor(api: Poseidon2Api, subjectSecret: string, credentialSalt: string): Promise<string> {
  return poseidon2Hash(api, [COMMITMENT_DOMAIN, subjectSecret, credentialSalt]);
}

function expectedProofFields(input: { credential: StoredCredential; gateIdHash: string; originHash: string; challengeHash: string; proofExpiresAt: string; proofCreatedAt: string; privateAppId: string; loginNullifier: string }): string[] {
  return [
    input.credential.credentialRoot,
    input.gateIdHash,
    u64ToFieldHex(input.credential.epoch),
    input.originHash,
    input.challengeHash,
    u64ToFieldHex(seconds(input.proofExpiresAt)),
    u64ToFieldHex(seconds(input.proofCreatedAt)),
    input.privateAppId,
    input.loginNullifier,
  ].map(canonicalFieldHex);
}

/**
 * Public timestamps must not identify the holder: the credential's own expiry is close to unique, and
 * milliseconds expose the device clock offset. The proof therefore always expires with the challenge.
 */
function proofTimes(challenge: ChallengeResponse, credential: StoredCredential) {
  const now = Date.now();
  const challengeExpiry = Date.parse(challenge.expiresAt);
  const credentialExpiry = Date.parse(credential.expiresAt);
  if (challengeExpiry <= now || credentialExpiry <= now) throw new Error("The credential or login challenge has expired");
  if (challengeExpiry > now + MAX_CHALLENGE_LIFETIME_MS) throw new Error("The host sent a login challenge that stays valid for too long");
  if (credentialExpiry < challengeExpiry) throw new Error("This credential is about to expire. Enroll again before logging in");
  return { proofCreatedAt: new Date(Math.floor(now / 1_000) * 1_000).toISOString(), proofExpiresAt: new Date(challengeExpiry).toISOString() };
}

/** Generate an UltraHonk membership proof entirely in the hosted-login page.
 * @param _api - Optional pre-initialised Barretenberg instance (for testing only). */
export async function proveMembership({ challenge, credential, onStatus, _api }: { challenge: ChallengeResponse; credential: StoredCredential; onStatus?: (message: string) => void; _api?: Barretenberg }): Promise<ProofResult> {
  const { proofCreatedAt, proofExpiresAt } = proofTimes(challenge, credential);

  onStatus?.("Loading the pinned membership circuit");
  const circuit = await loadCircuit();
  const gateIdHash = await hashTextToFieldHex(`veilpass:gate:${credential.gateId}`);
  const originHash = await hashTextToFieldHex(`veilpass:origin:${challenge.origin}`);
  const challengeHash = await hashBytesToFieldHex(base64urlToBytes(challenge.challenge));

  onStatus?.("Initializing the local proving engine");
  const ownedApi = !_api;
  const api = _api ?? await takeEngine();
  try {
    const privateAppId = await privateAppIdFor(api, credential.subjectSecret, gateIdHash, originHash);
    const loginNullifier = await loginNullifierFor(api, credential.subjectSecret, challengeHash, originHash);
    const publicInputs: PublicInputs = {
      gateId: credential.gateId,
      epoch: credential.epoch,
      origin: challenge.origin,
      challengeHash,
      credentialRoot: credential.credentialRoot,
      privateAppId,
      loginNullifier,
      proofCreatedAt,
      proofExpiresAt,
    };
    const noir = new Noir(circuit as never);
    await noir.init();
    onStatus?.("Creating the membership proof locally");
    const execution = await noir.execute({
      subject_secret: fieldHexToNoir(credential.subjectSecret),
      credential_salt: fieldHexToNoir(credential.credentialSalt),
      credential_expiry: seconds(credential.expiresAt),
      leaf_nonce: fieldHexToNoir(credential.leafNonce),
      merkle_path: credential.merklePath.map(fieldHexToNoir),
      path_is_right: credential.pathIsRight,
      revocation_hash: fieldHexToNoir(credential.revocationHash),
      credential_root: fieldHexToNoir(credential.credentialRoot),
      gate_id_hash: fieldHexToNoir(gateIdHash),
      epoch: credential.epoch,
      normalized_origin_hash: fieldHexToNoir(originHash),
      challenge_hash: fieldHexToNoir(challengeHash),
      proof_expiry: seconds(proofExpiresAt),
      current_time: seconds(proofCreatedAt),
      private_app_id: fieldHexToNoir(privateAppId),
      login_nullifier: fieldHexToNoir(loginNullifier),
    });
    const backend = new UltraHonkBackend(circuit.bytecode, api);
    const generated = await backend.generateProof(execution.witness);
    const expected = expectedProofFields({ credential, gateIdHash, originHash, challengeHash, proofExpiresAt, proofCreatedAt, privateAppId, loginNullifier });
    if (generated.publicInputs.map(canonicalFieldHex).join("") !== expected.join("")) throw new Error("Proof public inputs did not match the bound login request");
    return proofResultSchema.parse({ challengeId: challenge.challengeId, proof: base64(generated.proof), publicInputs });
  } finally {
    if (ownedApi) await api.destroy();
  }
}

function randomFieldHex(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  bytes[0] &= 0x1f;
  return fieldHexFromBytes(bytes);
}

/**
 * Used at enrollment. Only the commitment leaves the browser; the secret and the salt stay in local storage.
 * A renewal passes the stored secret so the private IDs stay the same. The salt is always new, so the commitment and the leaf are too.
 */
export async function createCredentialSecrets(reuse?: { subjectSecret: string }): Promise<{ subjectSecret: string; credentialSalt: string; commitment: string }> {
  const subjectSecret = reuse ? canonicalFieldHex(reuse.subjectSecret) : randomFieldHex();
  const credentialSalt = randomFieldHex();
  const api = await Barretenberg.new({ skipSrsInit: true });
  try {
    return { subjectSecret, credentialSalt, commitment: await credentialCommitmentFor(api, subjectSecret, credentialSalt) };
  } finally {
    await api.destroy();
  }
}
