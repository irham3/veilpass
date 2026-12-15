import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Fails when a published proof artifact no longer matches its manifest, or when the host starter's
// copy differs from the app's. Needs no Noir or Barretenberg binary. VEILPASS_PROOF_ROOT exists for the
// script's own tests; leave it unset in normal use.
const root = process.env.VEILPASS_PROOF_ROOT ?? process.cwd();
const directories = [join(root, "public", "proof"), join(root, "examples", "host-starter", "proof")];
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

const manifests = [];
for (const directory of directories) {
  const manifestText = await readFile(join(directory, "manifest.json"), "utf8");
  const manifest = JSON.parse(manifestText);
  const circuit = sha256(await readFile(join(directory, "veilpass_membership.json")));
  const key = sha256(await readFile(join(directory, "veilpass_membership.vk")));
  if (circuit !== manifest.circuitSha256) throw new Error(`${directory}: circuit hash ${circuit} does not match manifest.json`);
  if (key !== manifest.verificationKeySha256) throw new Error(`${directory}: verification key hash ${key} does not match manifest.json`);
  manifests.push(manifestText);
}
if (manifests[0] !== manifests[1]) throw new Error("The host-starter manifest differs from public/proof/manifest.json");
console.log("Proof artifacts match manifest.json in public/proof and examples/host-starter/proof");
