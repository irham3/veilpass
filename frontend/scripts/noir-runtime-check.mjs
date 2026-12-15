import { readFile } from "node:fs/promises";
import { Noir } from "@noir-lang/noir_js";
import { Barretenberg, UltraHonkBackend, UltraHonkVerifierBackend } from "@aztec/bb.js";

const circuit = JSON.parse(await readFile("public/proof/veilpass_membership.json", "utf8"));
const verificationKey = new Uint8Array(await readFile("public/proof/veilpass_membership.vk"));
const fixture = {
  subject_secret: "0x01",
  credential_salt: "0x07",
  credential_expiry: 1000,
  leaf_nonce: "0x04",
  merkle_path: Array.from({ length: 16 }, () => "0x00"),
  path_is_right: Array.from({ length: 16 }, () => false),
  credential_root: "0x305fe8195aee63e42d6e8915f2169b77aab13ef7cbd95e5fff950d3f0ce22387",
  gate_id_hash: "0x02",
  epoch: 3,
  normalized_origin_hash: "0x05",
  challenge_hash: "0x06",
  proof_expiry: 900,
  current_time: 800,
  private_app_id: "0x0aa1203a0c77773b9119b1a8f59a3ed3ac9f165326cd04249277fc5ce00e8a1e",
  login_nullifier: "0x1354d7f1cfd1c7a014549f7a2bf3f0d9ee214da18f934a3bc578e90cc6bf8b30",
  revocation_hash: "0x09",
};

const noir = new Noir(circuit);
await noir.init();
const execution = await noir.execute(fixture);
const api = await Barretenberg.new();
try {
  const proof = await new UltraHonkBackend(circuit.bytecode, api).generateProof(execution.witness);
  const verified = await new UltraHonkVerifierBackend(api).verifyProof({ ...proof, verificationKey });
  if (!verified) throw new Error("Pinned verification key rejected the generated membership proof");
  console.log(JSON.stringify({ proofBytes: proof.proof.byteLength, publicInputs: proof.publicInputs.length, verified }));
} finally {
  await api.destroy();
}
