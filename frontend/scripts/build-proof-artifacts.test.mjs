import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  mkdir: vi.fn(async () => undefined), readFile: vi.fn(async (path) => String(path).includes("fixture") ? Buffer.from("verification-key") : `{"path":"${process.cwd()}/packages/proof/circuits/membership/src/main.nr","dep":"/home/builder/nargo/github.com/noir-lang/poseidon/v0.4.0/src/poseidon2.nr"}`), writeFile: vi.fn(async () => undefined),
  existsSync: vi.fn(() => true), execFileSync: vi.fn(),
}));
vi.mock("node:fs/promises", () => ({ mkdir: mocks.mkdir, readFile: mocks.readFile, writeFile: mocks.writeFile }));
vi.mock("node:fs", () => ({ existsSync: mocks.existsSync }));
vi.mock("node:child_process", () => ({ execFileSync: mocks.execFileSync }));
vi.mock("node:os", () => ({ homedir: () => "/home/builder" }));

describe("proof artifact publisher", () => {
  afterEach(() => { vi.resetModules(); vi.clearAllMocks(); });

  it("writes the same pinned circuit, VK and manifest for the app and the host starter, without local paths", async () => {
    await import("./build-proof-artifacts.mjs?success");
    expect(mocks.execFileSync).toHaveBeenCalledOnce();
    expect(mocks.existsSync).toHaveBeenCalledTimes(2);
    const contents = mocks.writeFile.mock.calls.map(([, content]) => String(content));
    expect(contents).toHaveLength(6);
    expect(contents.slice(0, 3)).toEqual(contents.slice(3));
    expect(contents[0]).toBe('{"path":"src/main.nr","dep":"github.com/noir-lang/poseidon/v0.4.0/src/poseidon2.nr"}');
    const manifest = contents[2];
    expect(JSON.parse(manifest)).toMatchObject({ noir: "1.0.0-beta.22", barretenberg: "5.0.0-nightly.20260522" });
    expect(JSON.parse(manifest).circuitSha256).toHaveLength(64);
    expect(JSON.parse(manifest).verificationKeySha256).toHaveLength(64);
  });

  it("stops if the pinned build does not produce the circuit or VK", async () => {
    mocks.existsSync.mockReturnValueOnce(false);
    await expect(import("./build-proof-artifacts.mjs?missing")).rejects.toThrow("did not produce its circuit artifact");
    expect(mocks.writeFile).not.toHaveBeenCalled();
  });
});
