# `@veilpass/server`

Server-side proof-verification policy primitive for host applications integrating VeilPass. The library checks a submitted proof result against explicit host-owned origin/gate policy, a challenge-store callback, and a proof-verifier callback. It does **not** connect to PostgreSQL, issue challenges, read Soroban, load a verification key, configure rate limits, or create application sessions for you.

> **Product scope:** This package verifies logins for gates on Stellar Testnet and Mainnet. VeilPass has not had a formal security audit. It remains a verification primitive rather than a turnkey auth server: host applications must provide secure database, chain-policy, verifier-key, HTTP, abuse-control, and session adapters. Check [npm version history](https://www.npmjs.com/package/@veilpass/server?activeTab=versions) for the current published patch.

## Install

```sh
npm install @veilpass/server @veilpass/shared
```

This package uses Node.js crypto primitives and must run only in a trusted server runtime (Node.js 20+ is the supported VeilPass deployment baseline). Do not bundle it into a browser application, edge runtime without Node crypto compatibility, or client component.

## Public API

```ts
import {
  verifyVeilPassProof,
  type ChallengeConsumeInput,
  type ChallengeConsumeResult,
  type ChallengeStore,
  type GatePolicy,
  type ProofVerifier,
} from "@veilpass/server";
```

`verifyVeilPassProof(options)` returns a `VerifyResult` union. It accepts untrusted `proofResult: unknown` and validates it with the strict shared schema before verification.

```ts
type GatePolicy = {
  active: boolean;
  epoch: number;
  credentialRoot: string;
  owner?: string;
};

type ProofVerifier = (proofResult: ProofResult) => Promise<boolean> | boolean;

type ChallengeConsumeResult =
  | { ok: true }
  | { ok: false; error: VeilPassErrorCode };

type ChallengeStore = {
  consume(input: ChallengeConsumeInput): Promise<ChallengeConsumeResult>;
  precheck?(input: ChallengeConsumeInput): Promise<ChallengeConsumeResult>;
};
```

The full `ChallengeConsumeInput` fields are `challengeId`, `challengeHash`, `gateId`, `origin`, `loginNullifier`, and `proofExpiresAt`.

Before it compares, consumes or returns them, the verifier converts `challengeHash`, `credentialRoot`, `privateAppId` and `loginNullifier` to 64 lowercase hex characters with no `0x` prefix. Any value that is not a BN254 field element fails with `PROOF_INVALID`. The returned `privateAppId` therefore has exactly one spelling per holder, origin and gate, and your store receives `challengeHash` and `loginNullifier` in that form. If you call `store.consume` from another path, canonicalize those two values first with `canonicalFieldHex` from `@veilpass/shared`.

## Basic invocation

```ts
import { randomUUID } from "node:crypto";
import { verifyVeilPassProof } from "@veilpass/server";
// Not package exports: copy these three files from the host starter.
import { getGatePolicy } from "./lib/policy.mjs";
import { challengeStore } from "./lib/store.mjs";
import { verifyProof } from "./lib/zk.mjs";

const result = await verifyVeilPassProof({
  proofResult: requestBody,
  expectedOrigin: "https://app.example.com",
  expectedGateId: "premium-holder",
  store: challengeStore,
  policy: await getGatePolicy("premium-holder"),
  verifyProof,
  requestId: randomUUID(),
});

// Return `result` with Cache-Control: no-store. Create your own session only
// after `result.ok === true`. result.expiresAt is the proof expiry, about
// five minutes after you issued the challenge. It is not the session end:
// choose the session length yourself.
```

No package exports `getGatePolicy`, `challengeStore` or `verifyProof`. The [host starter](https://github.com/irham3/veilpass/tree/master/frontend/examples/host-starter) (`frontend/examples/host-starter`) has a working Postgres store in `lib/store.mjs`, a Soroban policy reader in `lib/policy.mjs` and a verifier pinned to the key in `lib/zk.mjs`; copy them and adapt. [Read the gate policy](https://veilpass.dev/docs/server#read-the-gate-policy) has the policy reader in TypeScript. Request parsing, origin resolution and HTTP response handling stay host-owned. Do not ship a permissive placeholder implementation for any of them.

### Stellar network

The verifier trusts the `GatePolicy` you pass, so your policy reader must use the same network as the login origin. Resolve both from one setting:

```ts
import { resolveStellarNetwork } from "@veilpass/server";

// There is no default network: an empty value throws.
// TESTNET has a default RPC. PUBLIC (Mainnet) throws unless you name a provider.
const network = resolveStellarNetwork(process.env.STELLAR_NETWORK, process.env.STELLAR_RPC_URL);
```

A Soroban RPC simulates a read for any caller. Compare the `passphrase` from its `getNetwork` method with `network.passphrase` before you trust a policy. [Testnet and Mainnet](https://veilpass.dev/docs/networks) lists the settings of both networks.

## What the verifier checks

The verifier performs these checks before returning success:

1. Strict proof result and public-input schema.
2. Normalized exact expected origin and expected gate ID.
3. Proof creation time (with a limited five-minute future clock-skew allowance) and proof expiry.
4. Active gate, matching epoch, and credential root.
5. Optional `store.precheck`, a read-only version of the store checks, so unknown, expired, spent or mismatched requests are refused before the proof check.
6. Your `verifyProof` callback, which must perform actual cryptographic verification using the pinned verification key for the deployed circuit.
7. `store.consume`, which must atomically bind and consume the challenge and nullifier.

`verifyVeilPassProof` does not throw. A `verifyProof` or store method that throws gives `SERVICE_UNAVAILABLE`; a `verifyProof` that does not return exactly `true` gives `PROOF_INVALID`.

The function does not itself query a chain. `GatePolicy` must come from a trusted current policy source and must fail closed if the policy read fails or is stale. Set `active: false` when the whole gate is disabled. Read the root from the chain on every login: revoking a credential publishes a new root, so a cached root keeps accepting revoked credentials. Do not derive policy or expected origin from untrusted proof inputs.

## Critical persistence contract

`ChallengeStore` has one required method, `consume`, and one optional method, `precheck`. Challenge issuance belongs to your HTTP adapter. Your implementation must be durable across application instances and concurrent requests. In one database transaction or equivalent atomic primitive, it must:

- find and lock the unspent challenge by ID;
- reject missing, expired, or spent challenges;
- compare the stored challenge digest, trusted origin, and gate ID with the supplied values;
- ensure `proofExpiresAt` does not exceed the server-issued challenge expiry;
- insert a unique digest of the login nullifier; and
- mark the challenge spent, committing both changes together.

If either the challenge or nullifier is already consumed, return `{ ok: false, error: "CHALLENGE_SPENT" }`. Return `PROOF_INVALID` for an unknown challenge, a different digest, or a `proofExpiresAt` later than the challenge expiry, `CHALLENGE_EXPIRED` for an expired challenge, and `ORIGIN_MISMATCH` or `GATE_MISMATCH` when those differ. Throw only for unexpected infrastructure failures. The verifier catches them and returns `SERVICE_UNAVAILABLE` without logging the error, so database messages do not leak.

`precheck` takes the same input and returns the same result as `consume`, but must not write or lock anything. Run the same checks as `consume`, plus a lookup of the nullifier digest, in one cheap indexed read; sharing one rule function between the two keeps them from drifting. It is advisory: an `ok` from `precheck` does not promise that `consume` will succeed, so never skip the transaction in `consume`. A request against a real challenge with a junk proof still costs one proof check, because a failed proof does not spend the challenge. Rate-limit your challenge and verify routes.

The challenge route must issue 32 bytes of cryptographically secure random entropy, base64url-encode those raw bytes for the challenge response, and store only the protocol digest server-side. To match the current circuit, the public `challengeHash` is `fieldHexFromDigest(SHA256(base64urlDecode(challenge)))`; the helper maps the digest to the canonical 253-bit BN254 field representation. Do not hash the base64url text, compare the opaque challenge string as the field value, or invent a different encoding. The issuance and verification implementations must use compatible schema, encoding, gate, origin, and expiry rules. See lib/store.mjs in the [host starter](https://github.com/irham3/veilpass/tree/master/frontend/examples/host-starter) for a Postgres version that issues and consumes challenges, and packages/shared/src/field.ts for the field helpers.

## Verification key and public inputs

Your server needs one file: `veilpass_membership.vk`, the UltraHonk verification key. A login service serves it at its `/proof/` path. For Testnet that is `https://login-testnet.veilpass.dev/proof/veilpass_membership.vk`, with `manifest.json` in the same folder. Download the key once, check its SHA-256 against `verificationKeySha256` in the manifest, commit it next to your server code and load it from disk. Do not fetch it from the login origin on each request.

| File in `/proof/` | Does your server use it | What it is |
| --- | --- | --- |
| `veilpass_membership.vk` | Yes | The verification key. Its SHA-256 must equal `verificationKeySha256` in the manifest |
| `manifest.json` | Once, to check the key | The `noir` and `barretenberg` versions, `circuitSha256` and `verificationKeySha256` |
| `veilpass_membership.json` | No | The compiled circuit the login page uses to build the proof in the browser |

Pin `@aztec/bb.js` to the exact `barretenberg` version in the manifest, `5.0.0-nightly.20260522` at 0.4.0, with no `^` or `~` range. The key and the library are released as a pair. When VeilPass publishes a new circuit, update the key, the manifest and the pin together; a mismatched key rejects every proof.

Your `verifyProof` callback turns `proofResult.publicInputs` into the array the verifier expects. The order is fixed by the circuit, and each value is `0x` followed by `canonicalFieldHex(value)`. A wrong order, prefix or encoding makes every proof fail.

| # | Value | Comes from | Encoding |
| --- | --- | --- | --- |
| 1 | Credential root | `credentialRoot` | As is |
| 2 | Gate hash | `gateId` | `hashTextToFieldHex` of `veilpass:gate:` followed by the gate ID |
| 3 | Epoch | `epoch` | `u64ToFieldHex` |
| 4 | Origin hash | `origin` | `hashTextToFieldHex` of `veilpass:origin:` followed by the normalized origin |
| 5 | Challenge hash | `challengeHash` | As is |
| 6 | Proof expiry | `proofExpiresAt` | `u64ToFieldHex` of the ISO time in whole seconds |
| 7 | Proof creation | `proofCreatedAt` | `u64ToFieldHex` of the ISO time in whole seconds |
| 8 | Private app ID | `privateAppId` | As is |
| 9 | Login nullifier | `loginNullifier` | As is |

```ts
import { readFile } from "node:fs/promises";
import { BackendType, Barretenberg, UltraHonkVerifierBackend } from "@aztec/bb.js";
import { canonicalFieldHex, hashTextToFieldHex, u64ToFieldHex, type ProofResult } from "@veilpass/shared";

const verificationKey = new Uint8Array(await readFile("proof/veilpass_membership.vk"));
// The two fixed points of the public setup that a check needs. The library refuses any other g2Point.
const g1Generator = new Uint8Array(64);
g1Generator[31] = 1;
g1Generator[63] = 2;
const g2Point = new Uint8Array(Buffer.from("0118c4d5b837bcc2bc89b5b398b5974e9f5944073b32078b7e231fec938883b0260e01b251f6f1c7e7ff4e580791dee8ea51d87a358e038b4efe30fac09383c122febda3c0c0632a56475b4214e5615e11e6dd3f96e6cea2854a87d4dacc5e5504fc6369f7110fe3d25156c1bb9a72859cf2a04641f99ba4ee413c80da6a5fe4", "hex"));
const seconds = (iso: string) => Math.floor(Date.parse(iso) / 1_000);

export async function verifyProof(proofResult: ProofResult): Promise<boolean> {
  const input = proofResult.publicInputs;
  const publicInputs = [
    input.credentialRoot,
    await hashTextToFieldHex("veilpass:gate:" + input.gateId),
    u64ToFieldHex(input.epoch),
    await hashTextToFieldHex("veilpass:origin:" + input.origin),
    input.challengeHash,
    u64ToFieldHex(seconds(input.proofExpiresAt)),
    u64ToFieldHex(seconds(input.proofCreatedAt)),
    input.privateAppId,
    input.loginNullifier,
  ].map((value) => "0x" + canonicalFieldHex(value));
  const proof = Uint8Array.from(Buffer.from(proofResult.proof, "base64"));
  const api = await Barretenberg.new({ backend: BackendType.Wasm, skipSrsInit: true });
  try {
    await api.srsInitSrs({ pointsBuf: g1Generator, numPoints: 1, g2Point });
    return await new UltraHonkVerifierBackend(api).verifyProof({ proof, publicInputs, verificationKey });
  } catch {
    return false; // an unreadable proof
  } finally {
    await api.destroy();
  }
}
```

A working version is `lib/zk.mjs` in the host starter (`frontend/examples/host-starter`).

## HTTP boundary requirements

For the SDK to work, the host serves both endpoints on the same origin as the page:

### `POST /api/challenges`

- Accept a strict JSON object with `gateId`; reject unknown fields and oversized bodies.
- Resolve the host origin from trusted configuration/request validation and check an allowlist of exact HTTPS origins.
- Check that the requested gate is enabled for this host.
- Persist challenge digest, gate, origin, expiry, and unused state before returning `201` and `Cache-Control: no-store`. Use a five-minute expiry. The login popup refuses a challenge that stays valid for more than ten minutes.
- Return `challengeId`, base64url `challenge`, `gateId`, `origin`, and ISO-8601 `expiresAt`.
- Apply rate limits and anti-abuse controls.

### `POST /api/verify`

- Accept a strict `ProofResult` with a size cap and no request-body logging.
- Resolve trusted origin and gate policy on the server; reject mismatch before creating a session.
- Call `verifyVeilPassProof` with the current policy, durable store, and pinned cryptographic verifier.
- Return the safe `VerifyResult` union with `Cache-Control: no-store`.
- On success only, create your own opaque server session and set a host-only `Secure`, `HttpOnly`, `SameSite=Lax` cookie. The proof's `expiresAt` only limits when the proof can be submitted; choose the session length yourself. A credential that is revoked or expires after login keeps working until that session ends, so keep sessions short when revocation has to take effect quickly.

The current `0.5.x` browser SDK calls exactly `/api/challenges` and `/api/verify`; those paths are not configurable.

## Error results

Failures resolve to `{ ok: false, error, requestId }`; they are not thrown by `verifyVeilPassProof`. The error codes are defined by `@veilpass/shared`: `PROOF_INVALID`, `ORIGIN_MISMATCH`, `GATE_MISMATCH`, `CHALLENGE_EXPIRED`, `CHALLENGE_SPENT`, `CREDENTIAL_EXPIRED`, `CREDENTIAL_REVOKED`, `STALE_EPOCH`, and the other stable wallet/service codes. The function logs only a request ID, typed reason, and optional safe stage. Never log the submitted proof, challenge ID/hash, nullifier, revocation hash, or raw public-input object in your own observability layer.

## Privacy boundary

The successful response contains eligibility and origin-scoped identity fields; it excludes the Stellar wallet address. The host's verification endpoint still receives proof bytes and public inputs, including the root, private app ID, nullifier, and challenge binding. Treat these as sensitive transient values and do not persist, log, attach to traces, or expose them to browser application code. VeilPass does not hide IP address, timing, browser/device fingerprint, issuer-side enrollment knowledge, or later on-chain activity.

## Compatibility, testing, and release

The package's public entry point and exported TypeScript types are listed in [`package.json`](https://github.com/irham3/veilpass/blob/master/frontend/packages/server/package.json). Lock `@veilpass/server` and `@veilpass/shared` together and add integration tests for valid proof, expired/spent challenge, origin/gate mismatch, stale epoch/root, revocation, concurrent replay, verifier failure, and session-cookie flags before production use.

Repository checks from `frontend/`:

```sh
npm ci
npm run typecheck
npm run test:coverage
npm run test:coverage:all
npm run pack:check
```

Read the [API reference](https://veilpass.dev/docs/api), [threat model](https://veilpass.dev/docs/threat-model), and [privacy model](https://veilpass.dev/docs/privacy). Report security vulnerabilities privately to the repository owner. MIT license: [`LICENSE`](https://github.com/irham3/veilpass/blob/master/LICENSE).
