/** Illustration data. The IDs match the demo simulation in lib/demo/machine.ts; the wallet is made up. */
export const SAMPLE_WALLET = "GBRP…6K2P";
export type AppKey = "a" | "b" | "c";
export const APP_NAMES: Record<AppKey, string> = { a: "App A", b: "App B", c: "Your app" };
export const APP_SAMPLES: Record<AppKey, { host: string; id: string }> = {
  a: { host: "app-a-testnet.veilpass.dev", id: "vp_appA_72f1" },
  b: { host: "app-b-testnet.veilpass.dev", id: "vp_appB_19c8" },
  c: { host: "yourapp.xyz", id: "vp_yours_e41b" },
};
