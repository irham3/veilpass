import { BackendType, Barretenberg } from "@aztec/bb.js";

// Checking a proof needs two fixed points of the public setup: the BN254 generator (1, 2) and [x]_2 of the Aztec
// ceremony. The library refuses any other [x]_2. Only proving needs the full point list, and in Node bb.js can save
// that download as an empty file, which failed valid logins after a cold start.
const G1_GENERATOR = new Uint8Array(64);
G1_GENERATOR[31] = 1;
G1_GENERATOR[63] = 2;
export const SETUP_G2_POINT = new Uint8Array(Buffer.from("0118c4d5b837bcc2bc89b5b398b5974e9f5944073b32078b7e231fec938883b0260e01b251f6f1c7e7ff4e580791dee8ea51d87a358e038b4efe30fac09383c122febda3c0c0632a56475b4214e5615e11e6dd3f96e6cea2854a87d4dacc5e5504fc6369f7110fe3d25156c1bb9a72859cf2a04641f99ba4ee413c80da6a5fe4", "hex"));

/** A Barretenberg instance that can verify but not prove. Needs no network and no disk. The caller destroys it. */
export async function createVerifierApi(): Promise<Barretenberg> {
  const api = await Barretenberg.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: G1_GENERATOR, numPoints: 1, g2Point: SETUP_G2_POINT });
    return api;
  } catch (error) {
    await api.destroy();
    throw error;
  }
}
