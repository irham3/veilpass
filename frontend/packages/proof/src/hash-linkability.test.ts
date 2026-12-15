import { Barretenberg, type GrumpkinPoint } from "@aztec/bb.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { privateAppIdFor } from "./noir";

/** The BN254 scalar field, which is also the base field of the Grumpkin curve y^2 = x^3 - 17. */
const R = BigInt("21888242871839275222246405745257275088548364400416034343698204186575808495617");
const toBytes = (value: bigint) => Uint8Array.from(Buffer.from((value % R).toString(16).padStart(64, "0"), "hex"));
const toBig = (bytes: Uint8Array) => BigInt(`0x${Buffer.from(bytes).toString("hex")}`);
const toHex = (value: bigint) => value.toString(16).padStart(64, "0");

const ZERO = BigInt(0);
const CURVE_B = BigInt(17);

const subjectSecret = BigInt("0x1234567890abcdef");
const gateIdHash = BigInt("0x2222");
const originA = BigInt("0x3333");
const originB = BigInt("0x4444");

let api: Barretenberg;
beforeAll(async () => { api = await Barretenberg.new({ skipSrsInit: true }); }, 60_000);
afterAll(async () => { await api.destroy(); });

const commit = async (scalars: bigint[]) => (await api.pedersenCommit({ inputs: scalars.map(toBytes), hashIndex: 0 })).point;
const negate = (point: GrumpkinPoint): GrumpkinPoint => ({ x: point.x, y: toBytes(R - toBig(point.y)) });

/** Everything a host can compute from one app ID: the IDs it would have on origin B under a linear hash. */
async function idsForOriginB(idA: bigint): Promise<bigint[]> {
  const root = await api.bn254FrSqrt({ input: toBytes((idA * idA % R * idA - CURVE_B + R) % R) });
  if (!root.isSquareRoot) return [];
  const delta = (await api.grumpkinAdd({ pointA: await commit([ZERO, ZERO, originB]), pointB: negate(await commit([ZERO, ZERO, originA])) })).point;
  const candidates: bigint[] = [];
  for (const y of [toBig(root.value), R - toBig(root.value)]) {
    candidates.push(toBig((await api.grumpkinAdd({ pointA: { x: toBytes(idA), y: toBytes(y) }, pointB: delta })).point.x));
  }
  return candidates;
}

describe("private app ID unlinkability", () => {
  it("documents why Pedersen was replaced: one app ID gives the same holder's ID on another origin", async () => {
    const pedersen = async (inputs: bigint[]) => toBig((await api.pedersenHash({ inputs: inputs.map(toBytes), hashIndex: 0 })).hash);
    const idA = await pedersen([subjectSecret, gateIdHash, originA]);
    const idB = await pedersen([subjectSecret, gateIdHash, originB]);
    expect(await idsForOriginB(idA)).toContain(idB);
  }, 60_000);

  it("the shipped Poseidon2 app ID resists the same derivation", async () => {
    const id = (origin: bigint) => privateAppIdFor(api, toHex(subjectSecret), toHex(gateIdHash), toHex(origin)).then((hex) => BigInt(`0x${hex}`));
    const idA = await id(originA);
    const idB = await id(originB);
    expect(idB).not.toBe(idA);
    expect(await idsForOriginB(idA)).not.toContain(idB);
  }, 60_000);
});
