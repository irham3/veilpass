# Mainnet deployment runbook

This runbook takes VeilPass from a merged release to one working gate on Stellar Mainnet. The Mainnet release is a beta. It has not had a formal security audit.

Only the project owner runs steps that create keys, spend XLM or change Vercel. Testnet keeps its own login service, database and keys throughout.

## Values

| Setting | Mainnet value |
| --- | --- |
| Login origin | `https://login-mainnet.veilpass.dev` |
| App A origin | `https://app-a-mainnet.veilpass.dev` |
| App B origin | `https://app-b-mainnet.veilpass.dev` |
| Gate ID | `premium-holder` |
| Gate rule | At least 1 XLM |
| Contract WASM SHA-256 | `f8b13295d1f5c91558127d4cf2bf1d8dad52976b9f6627b534f6440763104740` |

Run contract commands from the repository root and npm commands from `frontend/`. Set your Soroban RPC provider's URL first:

```sh
export MAINNET_RPC=https://your-rpc-provider.example
```

## 1. Rehearse on Testnet

Use a new Testnet identity. Friendbot funds it with Testnet XLM.

```sh
stellar keys generate veilpass-rehearsal --network testnet --fund
./contracts/veilpass-gate/scripts/gate.sh deploy --network testnet --source veilpass-rehearsal
```

Continue with the contract ID that `deploy` prints:

```sh
POLICY_HASH=$(printf '%s' 'veilpass-gate-v1|native|XLM|min=1' | shasum -a 256 | cut -d' ' -f1)
./contracts/veilpass-gate/scripts/gate.sh create --network testnet --contract <CONTRACT_ID> --source veilpass-rehearsal --policy-hash "$POLICY_HASH"
./contracts/veilpass-gate/scripts/gate.sh smoke --network testnet --contract <CONTRACT_ID> --source veilpass-rehearsal
./contracts/veilpass-gate/scripts/gate.sh extend --network testnet --contract <CONTRACT_ID> --source veilpass-rehearsal
```

The rehearsal on 13 December 2026 used contract `CCAGLRRX5UG54JKKFGTCBOYRMC2RGTB2T32FE2LVS66K3I3C4LQZLV6E`. Its on-chain hash matched the repository, and a second `create` with the same gate ID failed with `GateExists`.

| Step | Testnet fee in XLM |
| --- | --- |
| `deploy`: upload the code, 7 days of rent | 1.350 |
| `deploy`: create the instance | 0.003 |
| `create`: extends the code to 60 days | 10.305 |
| Root update, as sent by one enrollment | 0.0005 |
| `extend`, already at 60 days | 0.001 |

Nearly all of this is rent for the contract code. The policy hash is a public record of the gate rule. The app does not check it, so keep the text that produced it.

## 2. Create the Mainnet keys

| Key | Used for | Needs XLM |
| --- | --- | --- |
| Gate owner | Creates the gate and signs every root update | Yes |
| Issuer | Signs credentials off-chain | No |

Generate both on a machine you trust, and store an offline backup of each before you fund anything. Neither key may have been used on Testnet. Never paste a secret into chat, a ticket or a command argument.

```sh
stellar keys generate veilpass-mainnet-owner
stellar keys generate veilpass-mainnet-issuer
```

The gate owner cannot be changed after `create`. Fund it with about 25 XLM. This covers the upload, the 1 XLM account reserve, about three months of later rent and a margin.

| Mainnet cost | Estimate in XLM |
| --- | --- |
| Upload the code, 120 days of rent paid in advance | 9.95 |
| Create the instance and the gate | Under 0.2 |
| Each enrollment or revocation | About 0.0005 |
| Rent after the first 90 days | About 2.5 per month |

The upload figure is a simulation against Mainnet on 13 December 2026. The others apply Mainnet's lower rent rate to the Testnet fees. Rent rises with the amount of state on the network, so check again if you deploy much later.

## 3. Deploy the contract and create the gate

> **Cannot be undone once sent**
>
> - **No upgrade.** The contract has no upgrade function. The WASM you deploy is the WASM this contract runs forever. A bug fix means a new contract and a new gate.
> - **Owner.** The account that signs `create` owns the gate for good. `create` has no owner change.
> - **Gate ID.** Anyone can register an unused gate ID on a deployed contract, and an ID that exists cannot be registered again.
> - **Policy hash.** `create` records it and nothing can change it afterwards.
> - **Fees.** Mainnet fees are not refunded.
>
> Check the owner, the gate ID, the policy hash and the WASM hash before you type `mainnet` at either prompt.

Set the policy hash in this shell first. It is the SHA-256 of the gate rule text, so keep the text with your records. This is the same text the Testnet rehearsal used, which matches the rule under Values (at least 1 XLM):

```sh
POLICY_HASH=$(printf '%s' 'veilpass-gate-v1|native|XLM|min=1' | shasum -a 256 | cut -d' ' -f1)
echo "$POLICY_HASH"
```

The output must be 64 lowercase hex characters. `deploy` checks it before it spends anything, and `create` needs it again.

`deploy` prints the WASM SHA-256 before it asks you to confirm. Stop if it differs from the hash under Values.

Run the next two commands back to back, in the same shell:

```sh
./contracts/veilpass-gate/scripts/gate.sh deploy --network mainnet --rpc-url "$MAINNET_RPC" --source veilpass-mainnet-owner --policy-hash "$POLICY_HASH"
./contracts/veilpass-gate/scripts/gate.sh create --network mainnet --rpc-url "$MAINNET_RPC" --contract <CONTRACT_ID> --gate premium-holder --source veilpass-mainnet-owner --policy-hash "$POLICY_HASH"
```

Then check what is on-chain:

```sh
stellar contract info hash --contract-id <CONTRACT_ID> --rpc-url "$MAINNET_RPC" --network-passphrase "Public Global Stellar Network ; September 2015"
./contracts/veilpass-gate/scripts/gate.sh smoke --network mainnet --rpc-url "$MAINNET_RPC" --contract <CONTRACT_ID> --gate premium-holder --source <OWNER_PUBLIC_KEY>
```

The command needs Stellar CLI 30 or later; if it is missing, run stellar contract info --help and report which subcommand shows the code hash.

The hash must equal the one under Values. The gate must show your owner, epoch 1 and a root of 64 zeros. If `create` fails with `GateExists`, choose another gate ID.

## 4. Prepare the database

Create a new Postgres database. Run the migration from a shell where `DATABASE_URL` holds the Mainnet connection string. `read -rs` keeps it out of the shell history.

```sh
read -rs DATABASE_URL && export DATABASE_URL
npm run db:migrate
unset DATABASE_URL
```

Turn on automatic backups before the first enrollment. The credential tree cannot be rebuilt from the chain, which holds only its root.

## 5. Configure Vercel

Create a second Vercel project from the same repository with `frontend` as its root directory, then add the three domains. Both projects deploy `master`.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_STELLAR_NETWORK` | `PUBLIC` |
| `NEXT_PUBLIC_STELLAR_RPC_URL` | Your provider. Browsers can see this URL, so restrict its key by origin if the provider allows it |
| `NEXT_PUBLIC_VEILPASS_CONTRACT_ID` | The contract ID from step 3 |
| `NEXT_PUBLIC_VEILPASS_SOURCE_ACCOUNT` | The owner's public key |
| `NEXT_PUBLIC_VEILPASS_LOGIN_ORIGIN`, `VEILPASS_LOGIN_ORIGIN` | The login origin |
| `NEXT_PUBLIC_VEILPASS_APP_A_ORIGIN`, `NEXT_PUBLIC_VEILPASS_APP_B_ORIGIN` | The App A and App B origins |
| `VEILPASS_HOST_ORIGIN` | Both app origins, separated by a comma |
| `NEXT_PUBLIC_VEILPASS_GATE_ID`, `VEILPASS_GATE_IDS` | `premium-holder` |
| `VEILPASS_ASSET_TYPE`, `VEILPASS_MIN_BALANCE` | `native`, `1` |
| `DATABASE_URL` | The Mainnet database. Mark as sensitive |
| `VEILPASS_ISSUER_SECRET` | The issuer secret. Mark as sensitive |
| `VEILPASS_GATE_OWNER_SECRET` | The owner secret. Mark as sensitive |

Set these for Production only, so that preview deployments cannot sign for the Mainnet gate. Leave `VEILPASS_CREDENTIAL_ROOT`, `VEILPASS_FIXTURE_CREDENTIAL` and `VEILPASS_SIMULATOR_KEY` unset. `NEXT_PUBLIC_*` values are fixed at build time, so redeploy after changing one.

`npm run env:validate` checks these values. It also reads `.env.local`, which fills any missing value with your Testnet one. Run it in a clean checkout without that file.

## 6. Accept the deployment

```sh
VEILPASS_ACCEPTANCE_LOGIN_ORIGIN=https://login-mainnet.veilpass.dev \
VEILPASS_ACCEPTANCE_APP_A_ORIGIN=https://app-a-mainnet.veilpass.dev \
VEILPASS_ACCEPTANCE_APP_B_ORIGIN=https://app-b-mainnet.veilpass.dev \
npm run production:acceptance
```

Then use a new wallet made for this test that holds at least 2 XLM:

1. Enroll at the Mainnet login origin.
2. Log in to App A twice. The private app ID must be the same.
3. Log in to App B. The private app ID must differ.
4. Send one captured proof twice from your own browser. The second response must be `CHALLENGE_SPENT`.

Record the contract ID, transactions, commit and results in `docs/evidence/sow2/mainnet-deployment.md`. Leave out the wallet address. Update the Mainnet column of `/docs/networks`, `llms.txt` and `pricing.md` in the same change.

## Monthly

- Check the owner's XLM balance.
- Extend the gate, the contract instance and its code to 60 days. Any funded identity can pay for it. `--source` takes an identity name from `stellar keys ls`, never a key.

  ```sh
  ./contracts/veilpass-gate/scripts/gate.sh extend --network mainnet --rpc-url "$MAINNET_RPC" --contract <CONTRACT_ID> --gate premium-holder --source <FUNDED_IDENTITY>
  ```

  New Mainnet entries start with 120 days, so the command changes nothing until fewer than 60 days remain. An enrollment extends the gate only when fewer than 30 days remain.
- Run `smoke` (the command in step 3) and confirm it still reads the gate.

## Restore archived entries

If nobody extends the contract in time, Soroban archives its entries. Reads and writes then fail until the owner restores them. Nothing is lost: restoring brings the entries back. There are three entries to restore: the gate, the contract instance and the contract code. Restore only the ones that are archived. `smoke` or an enrollment shows which one fails.

The owner signs these. `--source-account` takes the owner's identity name.

```sh
PASSPHRASE="Public Global Stellar Network ; September 2015"
KEY=$(printf '{"vec":[{"symbol":"Gate"},{"string":"%s"}]}' premium-holder | stellar xdr encode --type ScVal --input json)
stellar contract restore --id <CONTRACT_ID> --key-xdr "$KEY" --durability persistent --source-account veilpass-mainnet-owner --rpc-url "$MAINNET_RPC" --network-passphrase "$PASSPHRASE"
stellar contract restore --id <CONTRACT_ID> --source-account veilpass-mainnet-owner --rpc-url "$MAINNET_RPC" --network-passphrase "$PASSPHRASE"
stellar contract restore --wasm contracts/veilpass-gate/artifacts/veilpass_gate.wasm --source-account veilpass-mainnet-owner --rpc-url "$MAINNET_RPC" --network-passphrase "$PASSPHRASE"
```

The first command restores the gate entry, the second the contract instance (no key means the contract itself), the third the code. A restored entry gets only the network's minimum lifetime. Run `gate.sh extend` right after, then `smoke` to confirm.

## If something fails

| Situation | Action |
| --- | --- |
| Login fails and the log shows `StellarNetworkMismatchError` | The RPC URL serves another network. Correct `NEXT_PUBLIC_STELLAR_RPC_URL` and redeploy |
| Login fails after a deployment | Roll back the Mainnet project in Vercel. Testnet is not affected |
| The database tree and the on-chain root differ | Stop enrollment. Restore the database from the latest backup and compare its root with the chain. If they still differ, republish the restored root: the dashboard "Update root" form, with the on-chain root as the current root and the restored tree's root as the new root. Restoring an older backup drops every leaf committed on-chain after that backup, so those holders must enroll again. It also brings back the credentials revoked after the backup, so run `npm run credential:revoke` for each of them straight after you publish. Reopen enrollment only when the tree and the chain agree |
| The owner key leaks | Create a gate with a new ID and owner, and change the environment. Every holder must enroll again |
| The issuer key leaks | Stop enrollment. Set a new issuer secret and create a gate with a new ID. Every holder must enroll again |

## Revoking a credential

The only revocation that blocks a login is `npm run credential:revoke`, run from `frontend/`. It removes the credential from the gate's tree and publishes the new root.

Do not call the contract's `revoke` function. It still succeeds and emits an event, but no host has read that list since 0.3.0, so nothing is blocked and the credential keeps working.

```sh
npm run credential:revoke -- --gate premium-holder --hash <revocation hash>
```

The command loads no `.env` file. Set `DATABASE_URL`, `VEILPASS_GATE_OWNER_SECRET` and the public contract variables in the shell first. It cannot be undone. It blocks the credential, not the wallet: a holder who still meets the balance rule can enroll again and get a new one.
