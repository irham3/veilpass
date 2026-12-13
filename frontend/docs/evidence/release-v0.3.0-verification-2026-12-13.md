# VeilPass `v0.3.0` release verification, 13 December 2026

## Release identity

- Tag: [`v0.3.0`](https://github.com/irham3/veilpass/tree/v0.3.0)
- Tagged commit: `24f7501985d4d9289fed7655e8438ff739efd19d`
- [Release workflow run 49124121444](https://github.com/irham3/veilpass/actions/runs/49124121444): completed successfully.
- [GitHub Release](https://github.com/irham3/veilpass/releases/tag/v0.3.0): contains package tarballs and `SHA256SUMS`.
- [Master CI run 49123644532](https://github.com/irham3/veilpass/actions/runs/49123644532): passed before tagging.

This is a breaking release: `0.3.x` and `0.2.x` reject each other's payloads. See the [changelog](../../../CHANGELOG.md).

## npm registry

All three packages publish `0.3.0` as `latest`, use the tagged source commit, and have npm provenance attestations.

| Package | Version | `gitHead` | npm provenance |
| --- | --- | --- | --- |
| [`@veilpass/shared`](https://www.npmjs.com/package/@veilpass/shared) | `0.3.0` | `24f7501985d4d9289fed7655e8438ff739efd19d` | [Attestation](https://registry.npmjs.org/-/npm/v1/attestations/%40veilpass%2fshared@0.3.0) |
| [`@veilpass/sdk`](https://www.npmjs.com/package/@veilpass/sdk) | `0.3.0` | `24f7501985d4d9289fed7655e8438ff739efd19d` | [Attestation](https://registry.npmjs.org/-/npm/v1/attestations/%40veilpass%2fsdk@0.3.0) |
| [`@veilpass/server`](https://www.npmjs.com/package/@veilpass/server) | `0.3.0` | `24f7501985d4d9289fed7655e8438ff739efd19d` | [Attestation](https://registry.npmjs.org/-/npm/v1/attestations/%40veilpass%2fserver@0.3.0) |

An empty consumer project installed the three exact `0.3.0` versions from npm. Each imported from both CommonJS and ESM, and `npm audit signatures` verified the attestations.

## GitHub release archive checksums

The downloaded GitHub Release assets matched `SHA256SUMS`:

| Archive | SHA-256 |
| --- | --- |
| `veilpass-sdk-0.3.0.tgz` | `e9d7979fba31019971c7b3dbe33868f94ee21f0a9c45a0ae1343a3c71347e2ff` |
| `veilpass-server-0.3.0.tgz` | `e2a4cee8170b1c999d37d68167fdef72e6789e3a93bdfc4e7ea004a3316bef08` |
| `veilpass-shared-0.3.0.tgz` | `2b64f09870bcc3c04985c8c2ebde3a8fcce43aff893be6dc457cbbf2ac0288ca` |

## Live login check

On the live Testnet deployment, a new throwaway wallet enrolled, then logged in to App A and App B and received a different ID from each. The [host starter](../../examples/host-starter/README.md), installed with the published packages and a local Postgres, also completed a login. In both checks a test key signed in place of the Freighter extension.

## Scope and limits

This does not cover a login with the Freighter extension, a Mainnet deployment, or a consumer's own host routes, storage, verifier, chain policy and sessions.
