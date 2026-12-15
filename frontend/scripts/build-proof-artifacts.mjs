import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";

const circuitDirectory = join(process.cwd(), "packages", "proof", "circuits", "membership");
const target = join(circuitDirectory, "target");
const circuit = join(target, "veilpass_membership.json");
const verificationKey = join(target, "fixture", "vk");
const outputs = [join(process.cwd(), "public", "proof"), join(process.cwd(), "examples", "host-starter", "proof")];

// Re-run the pinned toolchain check before publishing any browser artifact.
execFileSync(process.execPath, [join(process.cwd(), "scripts", "noir-check.mjs")], { cwd: process.cwd(), stdio: "inherit" });
if (!existsSync(circuit) || !existsSync(verificationKey)) throw new Error("Pinned Noir build did not produce its circuit artifact and verification key");

// Nargo records absolute source paths: the circuit directory and its git dependency cache.
// Keep the builder's directories out of a file browsers download.
const circuitSource = (await readFile(circuit, "utf8"))
  .replaceAll(`${circuitDirectory}/`, "")
  .replaceAll(`${join(homedir(), "nargo")}/`, "");
const key = await readFile(verificationKey);
const sha256 = (data) => createHash("sha256").update(data).digest("hex");
const manifest = `${JSON.stringify({
  noir: "1.0.0-beta.22",
  barretenberg: "5.0.0-nightly.20260522",
  circuitSha256: sha256(circuitSource),
  verificationKeySha256: sha256(key),
}, null, 2)}\n`;

for (const output of outputs) {
  await mkdir(output, { recursive: true });
  await writeFile(join(output, "veilpass_membership.json"), circuitSource);
  await writeFile(join(output, "veilpass_membership.vk"), key);
  await writeFile(join(output, "manifest.json"), manifest);
}
