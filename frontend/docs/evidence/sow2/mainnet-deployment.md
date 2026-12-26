# Mainnet deployment, 18 December 2026

SOW 2, Deliverable 2. This record follows `frontend/docs/mainnet-runbook.md`. VeilPass has not had a formal security audit.

## Contract and gate

| Item | Value |
| --- | --- |
| Network | Stellar Mainnet (`Public Global Stellar Network ; September 2015`) |
| Contract ID | [`CAQYVY4CGCM72FJTQEE3OWNQBZJYTJWBE4BWIOEMB64FY6CVWHOOJPVL`](https://stellar.expert/explorer/public/contract/CAQYVY4CGCM72FJTQEE3OWNQBZJYTJWBE4BWIOEMB64FY6CVWHOOJPVL) |
| WASM SHA-256, on-chain and in `contracts/veilpass-gate/artifacts/` | `f8b13295d1f5c91558127d4cf2bf1d8dad52976b9f6627b534f6440763104740` |
| Gate ID | `premium-holder` |
| Gate rule | At least 1 XLM |
| Policy hash, SHA-256 of `veilpass-gate-v1\|native\|XLM\|min=1` | `929eaad841d835d9cbfb1617e24ce7322e185e518115b15efff84dfea992846d` |
| Gate owner | `GAYXR72SH2U2BMFGZW62K6BIWFMIT7IVF2ZLNKAGAODO423FIWZPEF5C`, a key made for Mainnet and not used on Testnet |
| State after `create` | Epoch 1, credential root of 64 zeros |
| Deployed from commit | `530a5d7` (`master`) |

## Transactions

| Step | Transaction | Ledger | Fee in XLM |
| --- | --- | --- | --- |
| Upload the code | [`9554f828…`](https://stellar.expert/explorer/public/tx/9554f82871eeab0ccbbfaaeaab491e3723f268413fcb32d7e6ba2930208c228d) | 66056596 | 8.8223 |
| Create the instance | [`f7929cc7…`](https://stellar.expert/explorer/public/tx/f7929cc7ff96697574f64c7893f4eb900b7d945943f9c32eeac769b19492f9fa) | 66056598 | 0.0178 |
| `create_gate` | [`330525f5…`](https://stellar.expert/explorer/public/tx/330525f54f3648a6d95c72dbb10355d1d79afbf338bb44f2e8b8d80c50c6cbf2) | 66056601 | 0.0600 |

The three transactions cost 8.90 XLM. A simulation before the upload priced it at 10.15 XLM.

## Hosted services

| Service | Origin |
| --- | --- |
| Login and enrollment | https://login.veilpass.dev |
| App A | https://app-a.veilpass.dev |
| App B | https://app-b.veilpass.dev |

Until 25 December 2026 these names served Testnet, and Mainnet ran only on `login-mainnet`, `app-a-mainnet` and `app-b-mainnet.veilpass.dev`. The `-mainnet` names still work. The checks and the login run below used them.

These run as a separate Vercel project with their own Postgres database and keys. The Testnet project, database and keys are unchanged.

## Checks

- `gate.sh smoke` against Mainnet read the gate (owner, epoch 1, empty root) and returned `false` for the fixture revocation.
- `GET https://login-mainnet.veilpass.dev/api/health` returned `ok: true` with every configuration check passing.
- `npm run production:acceptance` against the three Mainnet origins passed: service health, both host routes, one challenge per app origin, rejection of an untrusted origin, and the native XLM rule.

## Mainnet login run

On 18 December 2026 the project owner ran the login on the Mainnet demo hosts with a Varial wallet holding Mainnet XLM:

- Enrollment at `https://login-mainnet.veilpass.dev` succeeded. The login service published the new credential root in [`77ffcff7…`](https://stellar.expert/explorer/public/tx/77ffcff747b734e3e6207ced1fdba46c4debfa0ee5735e273cd8c4443456c706) (ledger 66056766, fee 0.0005 XLM). The gate now reads root `24b8455663341927a0faa3adb1a737df300c6efcd4445a06dee9947649787167` at epoch 1.
- Two logins to App A returned the same private app ID.
- A login to App B returned a different private app ID.
- Sending the same captured proof to `POST /api/verify` a second time returned `CHALLENGE_SPENT`.

## Changes on 25 December 2026

- The addresses without a network name moved to Mainnet ([#139](https://github.com/irham3/veilpass/pull/139)).
- `npm run production:acceptance` passed against both sets of Mainnet origins after the move.
- `@veilpass/shared`, `@veilpass/sdk` and `@veilpass/server` 0.5.0 are on npm with provenance. `resolveStellarNetwork` accepts `PUBLIC` and has no default network.
- The host starter, installed with the published 0.5.0 packages, read the Mainnet gate at epoch 1 with root `24b8455663…`.
- The project owner enrolled again and logged in with a real wallet, and reported no problems. No transaction or ID from that run is recorded here.

## Still to record

- The recording of this run, with the wallet address cut.
