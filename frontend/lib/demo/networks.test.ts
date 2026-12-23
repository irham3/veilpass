import { afterEach, expect, it, vi } from "vitest";

afterEach(() => vi.unstubAllEnvs());

it("keeps Testnet first and defaults to the deployment's own network on Mainnet", async () => {
  vi.stubEnv("NEXT_PUBLIC_STELLAR_NETWORK", "PUBLIC");
  vi.stubEnv("NEXT_PUBLIC_STELLAR_RPC_URL", "https://rpc.test");
  for (const name of ["LOGIN", "APP_A", "APP_B"]) vi.stubEnv(`NEXT_PUBLIC_VEILPASS_PEER_${name}_ORIGIN`, `https://${name.toLowerCase().replace("_", "-")}.test`);
  vi.resetModules();
  const { demoNetworks, mainnetDemoPath, pickDemoNetwork } = await import("./networks");
  const { demoGuideUrl } = await import("../public-app-links");
  expect(demoNetworks.map(({ key }) => key)).toEqual(["testnet", "mainnet"]);
  expect(pickDemoNetwork(undefined).key).toBe("mainnet");
  expect(mainnetDemoPath).toBe("/demo?network=mainnet");
  expect(demoGuideUrl).toMatch(/\/demo\?network=mainnet$/);
});
