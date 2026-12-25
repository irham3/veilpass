import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("puts Mainnet first and opens on it without a network in the address", async () => {
  vi.stubEnv("NEXT_PUBLIC_STELLAR_NETWORK", "PUBLIC");
  vi.stubEnv("NEXT_PUBLIC_STELLAR_RPC_URL", "https://rpc.test");
  for (const name of ["LOGIN", "APP_A", "APP_B"]) vi.stubEnv(`NEXT_PUBLIC_VEILPASS_PEER_${name}_ORIGIN`, `https://${name.toLowerCase().replace("_", "-")}.test`);
  vi.resetModules();
  const { demoNetworks, testnetDemoPath, pickDemoNetwork } = await import("./networks");
  const { demoGuideUrl, publicAppLinks } = await import("../public-app-links");
  expect(demoNetworks.map(({ key }) => key)).toEqual(["mainnet", "testnet"]);
  expect(pickDemoNetwork(undefined).key).toBe("mainnet");
  expect(testnetDemoPath).toBe("/demo?network=testnet");
  expect(publicAppLinks.login).toBe("https://login.veilpass.dev");
  expect(demoGuideUrl).toMatch(/\/demo$/);
});
