# VeilPass host starter

A small, working host for [VeilPass](https://veilpass.dev) on Stellar Testnet or Mainnet. It is the part your app has to provide: a challenge route, a proof-verification route, and a session. About 400 lines of JavaScript, Express and Postgres.

Your app learns that the user passed the gate and gets an ID scoped to your origin. It never receives the wallet address.

## Run it

You need Node 22.12 or newer and Docker (or any Postgres).

```bash
cd frontend/examples/host-starter
cp .env.example .env            # then set SESSION_SECRET: openssl rand -hex 32
docker compose up -d --wait
npm install
npm run db:init
npm start
```

`--wait` returns once Postgres reports healthy. With your own Postgres, `npm run db:init` also retries for about 15 seconds. The compose database listens on 127.0.0.1 only and uses fixed local credentials: do not reuse them anywhere else. `npm start` stops at once and lists every missing or invalid setting by name.

Open http://localhost:3000. The server listens on `PORT` (default 3000); if you change it, change `HOST_ORIGIN` to match, because challenges are bound to that exact origin. If you have not enrolled yet, use the Enroll link on that page: it needs Varial on Stellar Testnet and at least 1 XLM. Then press **Log in with VeilPass**.

Test it: `npm test` runs the startup-check tests with Node's built-in runner.

## Choose the network

`.env.example` is ready for Testnet. For Mainnet, replace its Testnet block with the commented Mainnet block:

| Variable | Testnet | Mainnet |
| --- | --- | --- |
| `STELLAR_NETWORK` | `TESTNET` | `PUBLIC` |
| `STELLAR_RPC_URL` | optional | required: your Soroban RPC provider |
| `LOGIN_ORIGIN` | `https://login-testnet.veilpass.dev` | `https://login.veilpass.dev`, or the login service of your own gate |
| `VEILPASS_CONTRACT_ID`, `GATE_ID` | public Testnet gate | public Mainnet gate, or your own |

The public Mainnet gate is `premium-holder` (at least 1 XLM), with login origin `https://login.veilpass.dev` and contract `CAQYVY4CGCM72FJTQEE3OWNQBZJYTJWBE4BWIOEMB64FY6CVWHOOJPVL`. VeilPass has not had a formal security audit.

The server asks the RPC which network it serves and does not start if the answer differs from `STELLAR_NETWORK`. It cannot check the login service the same way. If `LOGIN_ORIGIN` points to the other network, logins are rejected because the credential is not under your gate's root.

Give each network its own `DATABASE_URL` and `SESSION_SECRET`. With a shared secret, a Testnet session cookie also works on the Mainnet host.

`CRS_PATH` is optional: where bb.js caches its CRS file. The default is `.crs` next to `server.mjs`.

## What each file does

| File | Job |
| --- | --- |
| `server.mjs` | `POST /api/challenges`, `POST /api/verify`, `GET /api/session`, `DELETE /api/session` (log out). Only the exact `HOST_ORIGIN` may call the POST and DELETE routes. |
| `lib/config.mjs`, `lib/env.mjs` | Read and check the environment once at startup, then stop with a list of problems. Other files read settings from here. |
| `lib/status.mjs` | Maps a failed verification to 403, 503 or 400, like the reference app. |
| `lib/store.mjs` | Issues challenges and spends challenge and nullifier in one Postgres transaction, so a proof cannot be replayed. |
| `lib/policy.mjs` | Selects the Stellar network and reads the gate root and epoch from the Soroban contract. A revoked credential is no longer under the root. If the read fails, login fails closed. |
| `lib/zk.mjs` | Verifies the UltraHonk proof against the pinned key in `proof/`. |
| `lib/session.mjs` | A signed, HttpOnly cookie holding the scoped ID. Over HTTPS it is named `__Host-vp_session`, so a sibling subdomain cannot overwrite it. |
| `src/client.js` | The browser side: `@veilpass/sdk` `login()` from a click. |

It uses the published packages `@veilpass/sdk`, `@veilpass/server` and `@veilpass/shared`.

## Before you ship something like this

This is a starting point, not a hardened service.

- **Pinned proof files.** `proof/` is copied from the VeilPass release this was built against (`proof/manifest.json`). Update all three files together when the circuit changes; a mismatched key rejects every proof.
- **One verification at a time.** `lib/zk.mjs` verifies proofs one by one. At most `VERIFY_QUEUE_MAX` (default 8) run or wait, and a caller whose verification takes longer than `VERIFY_TIMEOUT_MS` (default 30000) stops waiting; the slow verification keeps its slot until it finishes. Both answer 503 `SERVICE_UNAVAILABLE`, and clients retry with a fresh challenge. Use a worker pool if you expect load.
- **No rate limiting.** The store's `precheck` refuses an unknown, expired, spent or mismatched challenge before the proof check, so a made-up request costs one database read. Someone can still request a real challenge and post junk proofs against it, and each one costs a full verification. Put limits on `/api/challenges` and `/api/verify` yourself.
- **Session length.** A login lasts `SESSION_HOURS`, 12 by default. The proof expires after 5 minutes, but that only limits when it can be submitted. A credential that is revoked or expires after login keeps working until its session ends, so pick a shorter length if revocation has to take effect quickly.
- **Stateless sessions.** The cookie cannot be revoked before it expires. Use a server-side session table if you need that. Log out clears the cookie, but a copied cookie works until it expires.
- **Do not log proofs or public inputs.** They are sensitive. The starter logs only request IDs and error codes.
- **Not anonymous.** The issuer saw the wallet at enrollment, and IP address, timing and on-chain activity are still visible.

## What was tested

Login, replay rejection, malformed input and the session cookie were run with a locally generated real proof, a local Postgres, and a local stand-in for the RPC that answered as Testnet and then as Mainnet. The policy reader was also run against the live Testnet gate. On 13 December 2026 the starter, installed with the published 0.4.x packages and a local Postgres, completed a browser login against the live Testnet login service; a throwaway test key signed in place of Varial. A login with the Varial extension and a login against a deployed Mainnet gate were not part of either check. On 22 December 2026, after the move to `@stellar/stellar-sdk` 17, the startup check and the policy reader were run again against the live Testnet and Mainnet gates. On 25 December 2026 the same two checks passed with the published 0.5.0 packages.
