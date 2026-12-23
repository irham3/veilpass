import { readFile } from "node:fs/promises";
import { join } from "node:path";

// Fails when the published circuit or verification key was not built from main.nr. The manifest check only compares
// files that change together in one commit. Run after proof:check, which compiles the source with the pinned toolchain.
const root = process.cwd();
const target = join(root, "packages", "proof", "circuits", "membership", "target");
const bytecode = async (path) => JSON.parse(await readFile(path, "utf8")).bytecode;

const compiled = await bytecode(join(target, "veilpass_membership.json"));
const key = await readFile(join(target, "fixture", "vk"));
if (!compiled) throw new Error("The compiled circuit has no bytecode");
for (const directory of [join(root, "public", "proof"), join(root, "examples", "host-starter", "proof")]) {
  if (await bytecode(join(directory, "veilpass_membership.json")) !== compiled) throw new Error(`${directory}: the circuit was not built from main.nr`);
  if (!key.equals(await readFile(join(directory, "veilpass_membership.vk")))) throw new Error(`${directory}: the verification key was not built from main.nr`);
}
console.log("The published circuit and verification key match main.nr");
