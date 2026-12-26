# Contract login trial

A Testnet experiment from 26 December 2026. A sample mint contract calls a trial gate, and the gate verifies a **zero-knowledge** proof from the VeilPass membership circuit in the same transaction. No server takes part in the decision.

This is not a product feature. The proof verifier is an unaudited beta, and every credential here is synthetic. Do not deploy it with real credentials.

## Result

| Measure | Value |
| --- | --- |
| Accepted transaction | [`16efcc82…b3e239a2`](https://stellar.expert/explorer/testnet/tx/16efcc82b0a3081644fdd71d840500f2f9988511a13abcfb71b663f9b3e239a2), ledger 6453780 |
| Trial gate | `CCOJC42XLYF75OA6WOG6MWRDCHHZODABGP5ZYC7IC7KCUHAGLSYVY2EP` |
| Sample mint | `CCDWTDE2CM2PMXTSLZDVICHQWGZ3VOV3IX3ZSV3EVQC7JFZTQVOTG4GR` |
| CPU instructions | 110,638,602, which is 27.7% of the 400 million allowed per transaction. Mainnet has the same limit |
| Fee charged | 0.0090423 XLM |
| Proof | 8,384 bytes, plus 288 bytes of public inputs |
| Transaction | 9,525 bytes of the 132,096 allowed |
| Gate WASM | 29,060 bytes, SHA-256 `a9b3a298f93a3e3134a0ff51748de8ba97d4d993560c50fd62338c466b62bfb2` |

| Attempt | Result |
| --- | --- |
| Valid proof | Mint succeeds |
| Proof copied for another recipient | Rejected, error 4 |
| Proof with one byte changed | Rejected, error 8 |
| Non-ZK proof of the same statement | Rejected, error 8 |
| Expired proof | Rejected, error 5 |
| Proof dated in the future | Rejected, error 5 |
| Same proof sent again | Rejected, error 6 |
| New proof from the same holder, for a second mint | Rejected, error 101 |
| Proof made for another app | Rejected, error 3 |
| Proof made before the root changed | Rejected, error 2 |
| Nullifier written as value + field modulus | Rejected, error 8 |
| Private ID written as value + field modulus | Rejected, error 8 |

The rejections happen in simulation, so they have no transaction hash.

## Versions

- Circuit: `frontend/packages/proof/circuits/membership`, unchanged. Its 15 tests also pass on Noir 1.0.0.
- Noir 1.0.0 and Barretenberg 6.1.0. The live VeilPass service still uses Noir 1.0.0-beta.22 and Barretenberg 5.0.0-nightly.20260522.
- Verifier: `ultrahonk_soroban_verifier` 0.2.0-beta.1 from [NethermindEth/rs-soroban-ultrahonk](https://github.com/NethermindEth/rs-soroban-ultrahonk), pinned to commit `f5b60dd`. The OpenZeppelin audit covers version 0.1 only.

## What a real version still needs

- **A grace period for roots.** Each enrollment changes the root, which breaks a proof that is on its way. The gate has to accept a root that was replaced moments ago, while a revocation has to clear it at once.
- **A relayer.** The account that sends the transaction is public. If the enrolled wallet sends it, the link is visible.
- **Proofs from the browser.** These were made with the `bb` command line. The browser package has to move to the same Barretenberg version, and the live verification key changes with it.
- **An audited verifier.**

## Run it again

You need `nargo` 1.0.0, `bb` 6.1.0, the Stellar CLI 30 and `python3`. The script makes and funds a new Testnet account on each run. It takes about two minutes.

```bash
stellar contract build --optimize
./run-testnet.sh target/wasm32v1-none/release /tmp/contract-login-trial
```
