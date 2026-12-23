import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";

const temporaryPaths = [];

async function projectRoot({ compiled = "real", circuit = "real", key = "key" } = {}) {
  const root = await mkdtemp(join(tmpdir(), "veilpass-proof-source-"));
  temporaryPaths.push(root);
  const target = join(root, "packages", "proof", "circuits", "membership", "target");
  await mkdir(join(target, "fixture"), { recursive: true });
  await writeFile(join(target, "veilpass_membership.json"), JSON.stringify({ bytecode: compiled }));
  await writeFile(join(target, "fixture", "vk"), "key");
  for (const directory of [join(root, "public", "proof"), join(root, "examples", "host-starter", "proof")]) {
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "veilpass_membership.json"), JSON.stringify({ bytecode: circuit }));
    await writeFile(join(directory, "veilpass_membership.vk"), key);
  }
  vi.spyOn(process, "cwd").mockReturnValue(root);
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.resetModules();
  await Promise.all(temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

it("accepts artifacts built from the source and refuses a swapped circuit or key", async () => {
  const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await projectRoot();
  await import("./check-proof-source.mjs?match");
  expect(log).toHaveBeenCalledWith(expect.stringContaining("match main.nr"));
  await projectRoot({ circuit: "weaker" });
  await expect(import("./check-proof-source.mjs?circuit")).rejects.toThrow("circuit was not built from main.nr");
  await projectRoot({ key: "other" });
  await expect(import("./check-proof-source.mjs?key")).rejects.toThrow("verification key was not built from main.nr");
  await projectRoot({ compiled: "" });
  await expect(import("./check-proof-source.mjs?empty")).rejects.toThrow("no bytecode");
});
