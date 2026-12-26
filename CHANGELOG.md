# Changelog

Notable changes to VeilPass are recorded here. Version entries describe source intended for the release tag; a package becomes publicly available only after the protected tag workflow publishes it.

## [Unreleased]

### Added

- The docs open with a "What is VeilPass" page that explains the problem, the flow and when VeilPass does not fit. There are new pages for the glossary, troubleshooting and upgrading, a search over every section (Ctrl+K or Cmd+K), and an edit link on each page.
- The Server verifier page has complete code for the two host routes, the Postgres store and the session.
- The docs have a Roadmap page and a page on how VeilPass is tested.
- A Testnet trial in `contracts/contract-login-trial`: a sample mint contract accepts a zero-knowledge proof from the VeilPass circuit. It is an experiment, not a feature you can use.
- People can enroll with xBull as well as Varial. The enrollment page asks which wallet to use, and its messages name that wallet. The issuer checks the signature the same way for both. The operator dashboard still uses Varial.
- On Testnet, a wallet with too little XLM gets a "Get free test XLM and enroll" button. It asks Friendbot, Stellar's faucet, from the visitor's browser and then continues the enrollment. Mainnet has no such button.

### Changed

- "How it works" on the landing page shows the flow in three steps: VeilPass checks the wallet, the browser keeps a pass, and each app gets its own ticket. Visitors can log in to App A or App B again and see that the ID stays the same.
- The Quickstart runs the host starter first, up to a working login, and then moves its parts into your app.

### Fixed

- The enrollment, privacy and API pages no longer describe Testnet only. The overview links to the release notes instead of a status report from September, and `llms.txt` names the current SDK version and when a private app ID changes.

- A valid login could fail with `PROOF_INVALID` just after a server started. In Node, bb.js can save its setup download as an empty file. The hosted app and the host starter now check proofs with two fixed points, so they download nothing and write no cache. If you copied `lib/zk.mjs` from the host starter, copy it again. `CRS_PATH` is no longer used.

## [0.5.0] - 2026-12-25

In the npm packages, one function changes: `resolveStellarNetwork` no longer falls back to Testnet. Payloads are the same as in 0.4.x, so an app can move its browser and server packages one at a time. The rest of this release covers the hosted app and its addresses.

### Breaking

- `resolveStellarNetwork` has no default network. It throws when the name is empty, where it used to return Testnet. Pass `TESTNET` or `PUBLIC`. This affects `@veilpass/shared`, and `@veilpass/sdk` and `@veilpass/server`, which export it again.
- The hosted app needs `NEXT_PUBLIC_STELLAR_NETWORK`, and the host starter needs `STELLAR_NETWORK`. Both example env files already set it to `TESTNET`.
- `login.veilpass.dev`, `app-a.veilpass.dev`, `app-b.veilpass.dev` and `veilpass.dev` now serve Stellar Mainnet. An address without a network name used to mean Testnet. A Testnet app that still sets its login origin to `https://login.veilpass.dev` must change it to `https://login-testnet.veilpass.dev`, and its users enroll there once more. The README of the 0.4.4 packages still shows the old address.

### Changed

- App A, App B and the demo guide say that the login can open in a new tab. Browsers on a Mac do that when they are full screen.
- Testnet has its own addresses: `login-testnet.veilpass.dev`, `app-a-testnet.veilpass.dev` and `app-b-testnet.veilpass.dev`. The docs, the demo guide and the examples use them. The `-mainnet` addresses keep working for people who enrolled on them.
- The header, the demo guide and both demo apps share one network picker that shows Mainnet and Testnet side by side with the current one filled in. It replaces the "Switch to" link.
- `/demo` opens on Mainnet. The landing page also links to the free Testnet demo.
- The Mainnet service is no longer labelled a beta. It still has not had a formal security audit.
- `VEILPASS_LOGIN_ORIGIN` accepts a comma-separated list, for a login service that answers on two names.

## [0.4.4] - 2026-12-24

In the npm packages, only `@veilpass/sdk` changes: the login window opens centered, closes as soon as the proof arrives, and `login()` accepts `onVerifying`. `@veilpass/shared` and `@veilpass/server` have the same code as 0.4.3. The rest of this release covers the hosted app.

### Changed

- The SDK closes the login window as soon as it has the proof, instead of leaving it open while the host server checks it. `login()` takes an optional `onVerifying` callback for that time.
- The login window opens centered over the page that starts the login.
- The first login in a browser is faster. The proving engine downloads about 8 MB of setup data instead of about 20 MB, and it loads when enrollment finishes and when the login window opens, not after Continue is pressed.

### Added

- The demo guide has a Testnet or Mainnet beta choice, and its three buttons follow it. The landing page and the footer link to Mainnet. Before, only the enrollment, registry and demo app pages did.

### Fixed

- `@stellar/stellar-sdk` moves to 16.4.1. Version 16.3.0 can't read some of the data that Stellar protocol 30 introduced, on Mainnet and Testnet. No VeilPass flow is known to have failed because of it.

### Security

- `axios` moves to 1.23.0 ([GHSA-26pv-57r2-4g6r](https://github.com/advisories/GHSA-26pv-57r2-4g6r)).

## [0.4.3] - 2026-12-23

The npm packages carry one code change from 0.4.2: `@veilpass/shared` checks field elements against the BN254 scalar modulus. `@veilpass/sdk` and `@veilpass/server` now require that version. The rest of this release covers the hosted app.

### Added

- A public Mainnet beta gate: contract `CAQYVY4CGCM72FJTQEE3OWNQBZJYTJWBE4BWIOEMB64FY6CVWHOOJPVL`, gate `premium-holder` (at least 1 XLM), login origin `https://login-mainnet.veilpass.dev`, with App A and App B at `app-a-mainnet` and `app-b-mainnet`. The networks page, quickstart, README and host starter list these values. It has not had a formal security audit.
- `llms.txt`, `pricing.md` and the configuration page describe the Mainnet beta next to Testnet. The deployment record adds the first Mainnet login run.
- The login, enrollment, dashboard and demo app pages name their Stellar network. The header shows a Testnet or Mainnet beta badge, tab titles end with the network, and the login window says which network the proof is for. When `NEXT_PUBLIC_VEILPASS_PEER_*_ORIGIN` is set, the header links to the same page on the other network. The root of a login origin now opens enrollment instead of repeating the landing page.

### Fixed

- The landing page scrolls smoothly on computers without a GPU. The 3D tickets are drawn at most once per frame, and a browser that renders WebGL on the CPU shows the flat ticket. The wallet text on that ticket no longer runs past its edge.
- The host starter no longer logs a `Buffer()` deprecation warning at startup. It moves to `@stellar/stellar-sdk` 17, which dropped the decoder that caused it and needs Node 22.12 or newer ([#100](https://github.com/irham3/veilpass/issues/100)).
- `npm run production:acceptance` checks the host header's link to the demo guide. It still looked for the enrollment and landing-page links that the header dropped when the demo became one guided path.
- The login window no longer fails hydration, and a login that can't continue shows one button that says what to do. A credential that stopped working now names the likely cause, an enrollment in another browser ([#99](https://github.com/irham3/veilpass/issues/99)).
- Enrollment and login explain a lost connection instead of showing "Failed to fetch".
- Enrollment no longer hangs in Firefox when the visitor ignores its storage permission prompt.
- The 3D tickets on the landing page keep their condensed lettering in Safari. The text ran past the edge of the stub and over the stamp.
- Dead links and crashes have their own page with a way back.
- Docs tables keep error codes on one line and have their own accessible names. The error reference no longer assumes Testnet. On phones, the Copy buttons in the gate registry fit their label.

### Changed

- The landing page and the other pages have entrance and scroll animation built on the ticket: tickets are dealt onto the hero, app tickets tear away from the wallet stub, enrollment steps are punched one by one, and the response prints out as a receipt. The FAQ is a sheet of four coupons, sections meet at a perforated edge, the header takes the color of the section under it, and the old grey loading skeleton is gone. All of it stays still for visitors who ask for reduced motion.
- The landing page, demo, App A and App B, login, enrollment, gate registry and docs share one ticket design: the app's half of a ticket says Eligible and carries its private ID, and the wallet stub stays with the user. Pages fade in place when you move between them, and long docs paragraphs break between sentences. Login, enrollment, contract and server behavior are unchanged.
- Freighter is now called Varial. The app, docs and examples name Varial, with "formerly Freighter" where a user first meets it. The wallet dependency moves from `@stellar/freighter-api` 6.0.1 to `@stellar/varial-sdk` 7.0.0, its renamed successor with the same methods and extension protocol. The install link points to varialwallet.com.

### Security

- A wallet whose own key was retired on Stellar (weight 0) can no longer enroll. Before, a leaked key still worked after its owner had replaced it.
- Session checks share one small database pool and refuse malformed cookies first. Before, a burst of junk cookies could use up the database's connections and stop logins.
- Enrollment takes its gate lock on `DATABASE_URL_UNPOOLED` when that is set. The lock does not work through a transaction pooler and could stay held, which blocks enrollment. Enrollments and logins also no longer compete for the same connections.
- Revoking a credential first settles an interrupted enrollment, so the two can't leave the tree out of step with the contract.
- `@veilpass/shared` checks field elements against the BN254 scalar modulus. The constant held the base field modulus, which let a few values through in a second encoding. No exploit is known.
- Request bodies are counted while they are read, and old login challenges, nullifiers and sessions are deleted.
- A Horizon outage or rate limit answers `SERVICE_UNAVAILABLE` instead of saying the wallet is not eligible.
- The host starter refuses to be framed, and a session stops working when `GATE_ID` changes.
- CI checks that the published circuit and verification key were built from `main.nr`. The release workflow stops when a tag is not on `master`, runs in the `npm-release` environment, and runs no dependency install scripts.
- CI and release actions are pinned to exact commits, and CI checks the hashes of the Noir and Barretenberg downloads.
- `axios` moves to 1.21.0 ([GHSA-6746-99mh-37fc](https://github.com/advisories/GHSA-6746-99mh-37fc)).

## [0.4.2] - 2026-12-15

The npm packages carry no code change from 0.4.1. This release covers the hosted login, the enrollment service, the gate contract (redeployed on Testnet) and the runbook.

### Changed

- Enrolling again with the same wallet in the same browser keeps the private ID in every app. The browser reuses its stored secret with a new salt, so the issuer gets a new commitment and leaf while the ID stays the same. The browser remembers a short wallet label for this; it never leaves the browser.
- Before a different wallet replaces the credential in this browser, enrollment asks first. A credential saved before this change has no wallet label, so enrollment asks once whether it is the same wallet.
- Enrollment checks that this browser can store the credential, and asks it to keep the storage, before any Freighter prompt. A browser that cannot store it stops with nothing issued. When the browser does not promise to keep the storage, the completion screen says so.
- The login window reports an expired credential as expired and offers to renew it, without a request to the witness service.

### Fixed

- A login no longer fails when someone enrolls or a credential is revoked while the proof is being made. After proving, the login window asks for the witness again. If the gate root moved, it makes the proof once more with the new path before sending it to the app. If that second request fails, it sends the first proof and does not suggest enrolling again.
- `gate.sh deploy --network mainnet` now needs `--policy-hash` and checks it before it spends any XLM. Before, a bad or missing hash surfaced only at `create`, after the deploy had paid. Testnet `deploy` is unchanged.
- An enrollment whose root publication was interrupted no longer wedges the gate. The issuer saves the proposed leaf, and the leaves it replaces, in a new `credential_tree_pending` table before publishing. The next request that takes the gate lock compares the chain root with that record: it saves the issuance if the root landed, drops the record once the old transaction can no longer land (five minutes), and otherwise answers 503 and refunds the quota unit. A root that matches neither side is left alone and logged as `credential_tree_diverged`.
- A root read-back that lags after `update_root` is retried with backoff (about 7.5 seconds in total) instead of failing the enrollment. A send or read-back that stays unclear is logged as `root_publication_ambiguous`. Root transactions now expire after 180 seconds, and one that took more than a minute to prepare is not sent.
- A login whose witness lookup fails while the stored tree lags the chain reconciles the tree once and asks again, so an interrupted enrollment no longer shows other holders as revoked. That reconcile never waits for the gate lock: while an enrollment holds it the route answers 503 `SERVICE_UNAVAILABLE`, and one process runs at most one reconcile per gate at a time.
- Everything the issuer runs under the gate lock now uses the connection that holds the lock, so a lock holder never waits for a second pool connection.
- A rollback sent after a failed save is recorded on the pending row first. Reconcile does not save that issuance until the rollback transaction has expired, so a late rollback cannot move the chain away from the saved tree.

### Docs

- Mainnet runbook: step 3 sets `POLICY_HASH` in its own shell and lists what cannot be undone (no upgrade, owner, gate ID, policy hash, fees). The monthly section gives the full `extend` command. A new section explains how to restore archived entries. The database-restore row now covers republishing the root, holders who must enroll again, and revocations to redo.

### Added

- `GET /api/health` adds a per-gate `trees` array (`inSync`, `pending`) for requests that carry `Authorization: Bearer` with the new `VEILPASS_HEALTH_TOKEN`. The public response is unchanged.

### Upgrade

- Run `npm run db:migrate` before deploying. Migration 0008 only creates `veilpass.credential_tree_pending`. Deploy only after the gate contract from #72 (`update_root` with `expected_root`) is live: dropping an unconfirmed record is safe only because that contract refuses a late transaction once its expected root is gone.


## [0.4.1] - 2026-12-15

### Added

- `ChallengeStore` has an optional, read-only `precheck` with the same input and result as `consume`. When a store has one, `verifyVeilPassProof` calls it before the proof check, so an unknown, expired, spent or mismatched challenge, or a used nullifier, is refused with one database read instead of a full zk verification. `consume` still decides. The memory and Postgres stores and the host starter's store implement it, sharing one rule function with `consume`. A request against a real challenge with a junk proof still costs one verification; rate limits remain the host's job.
- Host starter: the verify queue holds at most `VERIFY_QUEUE_MAX` proofs (default 8) and stops waiting for a verification that takes longer than `VERIFY_TIMEOUT_MS` (default 30000). Both answer 503 `SERVICE_UNAVAILABLE`. A timed-out verification keeps its slot until it finishes, so slow proofs cannot run past the cap. The starter refuses to start when either setting is not a whole number in range.

### Fixed

- `verifyVeilPassProof` no longer throws. A `verifyProof` callback or store method that throws, or a store result without a valid error code, gives `SERVICE_UNAVAILABLE`. A `verifyProof` that returns anything other than exactly `true` gives `PROOF_INVALID`.
- `verifyVeilPassProof` now converts `privateAppId`, `loginNullifier`, `challengeHash` and `credentialRoot` to one form (64 lowercase hex characters, no `0x` prefix) before it compares, consumes or returns them, and rejects values that are not field elements with `PROOF_INVALID`. Before, a holder could spell one value in several ways and get several IDs or reuse a nullifier. Logins made by the hosted popup already used this form, so their IDs do not change. A host that accepted hand-made proofs may hold non-canonical IDs and should lowercase and pad them to 64 characters once.

### Host and login hardening

- In production the hosted login no longer falls back to the request's own loopback address when `VEILPASS_HOST_ORIGIN` or `VEILPASS_LOGIN_ORIGIN` is missing. Every request then fails with `SERVICE_UNAVAILABLE` and a `trusted_origin_misconfigured` log line. Local development keeps the fallback.
- Over HTTPS the session cookie is now named `__Host-vp_session`, in the hosted app and in the host starter, so a page on a sibling subdomain cannot plant its own session. Sessions that use the old `vp_session` name end once on upgrade and users log in again. Logout expires the cookie with `Secure` set.
- Production responses send `Strict-Transport-Security: max-age=63072000`, without `includeSubDomains`.
- `verifyVeilPassProof` rejects a proof expiry that is not a valid date with `PROOF_INVALID`. The schema already blocked this; the verifier no longer depends on it.
- The runbook and the contract docs say that the contract's `revoke` function blocks nothing. Use `npm run credential:revoke`.

## [0.4.0] - 2026-12-15

### Privacy fix (breaking)

- Version 0.3.x derived the private app ID, the login nullifier and the credential commitment with a Pedersen hash. Pedersen is linear, so anyone holding one app ID could compute the same holder's app ID for every other origin. These values now use Poseidon2 with a separate domain tag each. `packages/proof/src/hash-linkability.test.ts` runs the old derivation and shows it fails on the new IDs.
- The enrollment service no longer receives or stores the credential salt. It never used it, and with it the operator could map an app ID back to a wallet.
- The circuit, the verification key and the manifest changed. Hosts must replace the three files in `proof/` (`veilpass_membership.json`, `veilpass_membership.vk`, `manifest.json`). A host still on the 0.3.x key rejects every new proof.
- Every credential must be enrolled again, and every user gets a new private app ID once. Hosts that store `privateAppId` as an account key need a way to move accounts over, such as a one-time sign-in with another factor.
- The version moves to 0.4.0 to mark the protocol break.

### Error codes

- `verifyVeilPassProof` returns `CHALLENGE_EXPIRED` when the proof's lifetime has ended. It returned `CREDENTIAL_EXPIRED`, which told people to enroll again for a problem that a new login fixes. The proof always expires with the host's challenge, and the circuit enforces the credential's own expiry, so the verifier no longer returns `CREDENTIAL_EXPIRED`. If your host matches on that code, match `CHALLENGE_EXPIRED` instead.
- In the hosted login, a credential past its own expiry is reported as `CREDENTIAL_EXPIRED` (it was `CREDENTIAL_REVOKED` with Postgres and a 503 with the in-memory store), a gate outside `VEILPASS_GATE_IDS` as `GATE_MISMATCH` (it was `PROOF_INVALID`), and a missing or malformed `VEILPASS_HOST_ORIGIN` or `VEILPASS_LOGIN_ORIGIN` as `SERVICE_UNAVAILABLE` with a `trusted_origin_misconfigured` log line (it was `ORIGIN_MISMATCH`).

### SDK

- Closing the login window while `/api/verify` is running no longer rejects the login with `POPUP_CLOSED`. Once the proof is sent, the verify reply decides the result, because the server has already used the challenge and may have created a session. The overall timeout stops at the same point.
- An error body from your `/api/challenges` or `/api/verify` route now keeps its code, for example `RATE_LIMITED`, whatever the HTTP status. Any other failed or unreadable reply becomes `SERVICE_UNAVAILABLE` with the HTTP status in the message and the underlying error in `cause`, instead of a raw parser message.
- `timeoutMs` and `loginOrigin` are checked before anything opens. A bad value throws `VeilPassError` with the new code `INVALID_OPTIONS` (for `loginOrigin` this replaces a plain `Error`).
- A second `login()` on the same client while a window is open throws `LOGIN_IN_PROGRESS` instead of taking over the first window.
- `VeilPassError.code` is now typed `VeilPassLoginErrorCode` (the shared codes plus the SDK's own). `VeilPassErrorCode` and `VerifiedLogin` are re-exported from `@veilpass/sdk`. Code that builds a `VeilPassError` with a code outside that list no longer type-checks.

## [0.3.0] - 2026-12-13

### Privacy fix (breaking)

- Two hosts that compared request bodies could match the same holder, although `privateAppId` differs per origin. The credential commitment and revocation hash are now private circuit inputs, and the login nullifier includes the origin.
- The proof always expires with the host's challenge. The login page refuses a challenge valid for more than 10 minutes, which could otherwise reveal the credential's own expiry. `proofCreatedAt` is rounded down to the second.
- `publicInputsSchema` no longer has `credentialCommitment` and `revocationHash`, and `GatePolicy.isRevoked` is gone. Versions 0.2.x and 0.3.x reject each other's payloads, so upgrade `@veilpass/shared`, `@veilpass/sdk`, `@veilpass/server` and the three files in `proof/` together.
- Existing credentials and private app IDs keep working. Nobody needs to enroll again.

### Revocation

- `npm run credential:revoke` removes a credential from the gate's tree and publishes the new root. The contract's `revoke` list is no longer read, and the dashboard form for it is gone. The command loads no `.env` file: set the target's `DATABASE_URL`, `VEILPASS_GATE_OWNER_SECRET` and public contract variables in the shell, so it cannot reach production by accident.
- Operators upgrading from 0.2.x must run `npm run credential:revoke -- --gate <gate> --from-contract` before deploying. Otherwise credentials revoked through the contract work again.

### Network safety

- The app asks the RPC server which Stellar network it belongs to before reading a gate, and rejects the read on a mismatch. A Testnet RPC URL on a Mainnet deployment now fails every login instead of accepting Testnet credentials. Look for `StellarNetworkMismatchError` in the `gate_state_read_failed` log.
- The demo hosts are served on `NEXT_PUBLIC_VEILPASS_APP_A_ORIGIN` and `NEXT_PUBLIC_VEILPASS_APP_B_ORIGIN`. The hostnames were fixed before, so a second deployment showed the landing page instead.

### Host starter

- `STELLAR_NETWORK` selects Testnet or Mainnet. The server does not start on `PUBLIC` without `STELLAR_RPC_URL`, or when the RPC serves the other network. `LOGIN_ORIGIN` is now required.
- A request with malformed JSON no longer prints its body, which could contain a proof, to the log. The SDK now receives a readable error code.

### SDK

- `login()` waits 10 minutes by default instead of 2. The shorter limit closed the window while a first-time visitor was still enrolling. A challenge older than a minute is replaced when the window asks again, so login works right after a slow enrollment.

### Demo

- `/demo` is now one guided path on the live apps: enroll, log in to App A, log in to App B, compare the two IDs. The simulation moved below it for visitors without a wallet.
- App A and App B show the session they hold, what they know about the visitor, the next step and a sign-out button. Errors are written as sentences.
- The enrollment page starts with the action and recognizes a browser that is already enrolled.

### Packages

- The READMEs and a new [Testnet and Mainnet](https://veilpass.dev/docs/networks) docs page describe both networks.
- `@veilpass/shared/network` exports Testnet and Mainnet settings, re-exported by the SDK and server packages.

### Gate dashboard

- One form per operation with its own fields; create now takes a policy hash and a credential root separately, hex inputs start empty.
- Live status, copy and explorer links for on-chain values, an early wrong-owner check, and a refresh control.

### Fixed

- The host starter sends `requestId` with every rejection, so the SDK reports the real error code.

### Documentation

- Hosted docs now have a sticky grouped sidebar with per-page section links, previous and next links, and new Host starter and Configuration pages. Client, server, errors, identity, privacy and contract pages gained reference tables.

## [0.2.2] - 2026-09-29

### Documentation

- Refresh all three public package READMEs so the npm pages describe the released product scope, current SDK/server responsibilities, and two-origin developer example without stale release-status claims.
- Keep the package APIs and runtime behavior compatible with `0.2.1`; this is a documentation-only patch release.

### Release status

- Published on 29 September 2026 from protected tag [`v0.2.2`](https://github.com/irham3/veilpass/releases/tag/v0.2.2) through npm Trusted Publisher with provenance for all three packages.
- The GitHub Release contains the npm archives and `SHA256SUMS`; registry readmes, exact-version install, CJS/ESM imports, and archive hashes are verified in [release evidence](frontend/docs/evidence/release-v0.2.2-verification-2026-09-29.md).

## [0.2.1] - 2026-09-26

### Changed

- Expanded the GitHub README, hosted developer guides, `llms.txt`, pricing page, and package-root READMEs with the exact host/login trust boundaries, API ownership, setup prerequisites, privacy limits, error behavior, package exports, and production integration requirements.
- Added package-specific npm homepage and keyword metadata for the public SDK, server, and shared packages.
- Added `npm run docs:check` and a CI gate comparing implemented API methods/routes, public privacy claims, package README coverage, and package export metadata.
- Documented that the SDK requires host-owned `POST /api/challenges` and `POST /api/verify` routes, and that the server package is a verifier primitive rather than a turnkey backend.
- Clarified the safe Vercel deploy working directory and the additional owner/database/root setup required after generating a local env template.

### Fixed

- Corrected public docs that implied proof, commitment, nullifier, or revocation inputs were never received by a host. The wallet address remains excluded, while proof inputs are identified as sensitive transient data that must not be logged or persisted.
- Corrected the landing FAQ deployment instructions and clarified the per-credential revocation callback requirement in server integrations.
- Improved mobile E2E selectors for the documentation sidebar and aligned landing FAQ tests with the corrected copy.

### Security and runtime

- The server verifier accepts bounded client/server clock skew while keeping credential expiry and the server-issued challenge expiry enforced.
- The browser SDK suppresses duplicate proof messages while an in-flight verification is consuming the one-time challenge.

### Release status

- `@veilpass/shared`, `@veilpass/sdk`, and `@veilpass/server` version `0.2.1` were published on 27 September 2026 from the protected `v0.2.1` tag with npm provenance.
- The [GitHub Release](https://github.com/irham3/veilpass/releases/tag/v0.2.1) contains all three package archives and verified SHA256 checksums. See the [release verification](frontend/docs/evidence/release-v0.2.1-verification-2026-09-27.md).
- The hosted website and GitHub developer documentation were updated from the reviewed source before the package release.

## [0.2.0] - 2026-09-26

- Initial public npm release of `@veilpass/shared`, `@veilpass/sdk`, and `@veilpass/server`.
- The publication was performed manually without provenance; see the [release evidence](frontend/docs/evidence/delivery-status.md).
