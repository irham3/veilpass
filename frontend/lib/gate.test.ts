import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

it("uses the configured gate and falls back to the Testnet demo gate", async () => {
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_GATE_ID", " xlm-holder-mainnet ");
  expect((await import("./gate")).defaultGateId).toBe("xlm-holder-mainnet");
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_VEILPASS_GATE_ID", "");
  expect((await import("./gate")).defaultGateId).toBe("premium-holder");
});
