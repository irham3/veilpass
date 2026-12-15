import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const temporaryPaths = [];
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

// Builds a project root holding the app's and the host starter's proof folders.
async function projectRoot({ manifestCircuit, manifestKey, starterManifestSuffix = "" } = {}) {
  const root = await mkdtemp(join(tmpdir(), "veilpass-proof-manifest-"));
  temporaryPaths.push(root);
  const manifest = `${JSON.stringify({ noir: "1", barretenberg: "2", circuitSha256: manifestCircuit ?? sha256("circuit"), verificationKeySha256: manifestKey ?? sha256("key") }, null, 2)}\n`;
  for (const [directory, suffix] of [[join(root, "public", "proof"), ""], [join(root, "examples", "host-starter", "proof"), starterManifestSuffix]]) {
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, "veilpass_membership.json"), "circuit");
    await writeFile(join(directory, "veilpass_membership.vk"), "key");
    await writeFile(join(directory, "manifest.json"), manifest + suffix);
  }
  vi.stubEnv("VEILPASS_PROOF_ROOT", root);
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
  await Promise.all(temporaryPaths.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

describe("proof artifact hash check", () => {
  it("passes against the committed artifacts when no root is given", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await import("./check-proof-manifest.mjs?committed");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("match manifest.json"));
  });

  it("passes when both folders match their manifest and each other", async () => {
    await projectRoot();
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    await import("./check-proof-manifest.mjs?match");
    expect(log).toHaveBeenCalledWith(expect.stringContaining("match manifest.json"));
  });

  it("rejects a circuit file that no longer matches the manifest", async () => {
    await projectRoot({ manifestCircuit: "0".repeat(64) });
    await expect(import("./check-proof-manifest.mjs?circuit")).rejects.toThrow("circuit hash");
  });

  it("rejects a verification key that no longer matches the manifest", async () => {
    await projectRoot({ manifestKey: "0".repeat(64) });
    await expect(import("./check-proof-manifest.mjs?key")).rejects.toThrow("verification key hash");
  });

  it("rejects a host starter manifest that differs from the app's", async () => {
    await projectRoot({ starterManifestSuffix: "\n" });
    await expect(import("./check-proof-manifest.mjs?starter")).rejects.toThrow("host-starter manifest differs");
  });
});
