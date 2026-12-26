import { hostRoutes, install, loginButton, runStarter, testnetContractId, testnetSourceAccount } from "./samples";
import type { DocPage } from "./types";

const starterSource = { label: "Host starter source", href: "https://github.com/irham3/veilpass/tree/master/frontend/examples/host-starter" };

/** Pages written for someone new to VeilPass. The reference pages live in content.ts. */
export const guides: Record<string, DocPage> = {
  "": { title: "What is VeilPass", intro: "VeilPass is a login for Stellar apps. Your app learns that a visitor's wallet qualifies and recognizes that visitor next time. It never gets the wallet address.", sections: [
    { heading: "The problem it solves", body: "Some apps open a page or a feature only to people who hold an asset. The usual way is to ask them to connect a wallet, and that hands over the address. A Stellar address is public: anyone who has it can look up its balances and payment history, and two apps that both have it can tell they share a visitor. The app only needed a yes or no." },
    { heading: "How it works", body: "Steps 1 and 2 happen once per browser. Step 3 happens at every login, and your app is on the green side. Press a login button again: the app gets the same ID.", figure: "journey" },
    { heading: "What happens at a login", body: "The visitor has already enrolled, so the wallet stays closed. The whole exchange is between their browser and your server.", table: { head: ["Step", "Where", "What happens"], rows: [
      ["1", "Your page", "A click calls login() in the SDK, which opens the VeilPass login window"],
      ["2", "Your server", "POST /api/challenges returns a random value for one login. It works for your origin only and lasts five minutes"],
      ["3", "Login window", "The visitor's browser makes a zero-knowledge proof. It shows that the pass is valid for your gate and which ID belongs to your origin"],
      ["4", "Your page", "The SDK sends the proof to POST /api/verify on your server"],
      ["5", "Your server", "It reads the gate from the Stellar contract, checks the proof, marks the challenge as used and starts your own session"],
    ] } },
    { heading: "What your app receives", body: "A successful login returns eligibility, a private app ID, the gate ID, the epoch, your origin and the proof expiry. It does not contain the wallet address or the balance. While it checks a login, your server also handles the raw proof and its public inputs. Treat those as sensitive: do not log or store them." },
    { heading: "When it fits", body: "VeilPass answers one question: does this visitor hold what the gate asks for? Some needs are outside that question.", table: { head: ["You want", "Use VeilPass?"], rows: [
      ["Pages, downloads or a community for holders only", "Yes"],
      ["An account per visitor without knowing the wallet", "Yes. Offer another way to recover the account, because the ID lives in one browser"],
      ["To send a payment to the visitor or read their portfolio", "No. You need the address, so connect the wallet directly"],
      ["The balance at the moment of login", "No. It is checked at enrollment, and a pass lasts 30 days"],
      ["One identity across several sites or devices", "No. Each origin gets its own ID, and another browser gets a new one"],
      ["Visitors who cannot be traced at all", "No. VeilPass sees the address at enrollment, and it does not hide IP addresses or timing"],
    ] } },
    { heading: "Status", body: "The public service runs on Stellar Mainnet and Testnet and is free. VeilPass has not had a formal security audit, and there is no uptime guarantee." },
    { heading: "Where to go next", body: "Start with the Quickstart if you want to see a login work on your own machine.", links: [
      { label: "Quickstart: run a host and log in", href: "/docs/quickstart" },
      { label: "Glossary: gate, epoch, nullifier and the other terms", href: "/docs/glossary" },
      { label: "Server verifier: the code your server needs", href: "/docs/server" },
      { label: "Privacy model: what is hidden, and from whom", href: "/docs/privacy" },
      { label: "Troubleshooting: when a login fails", href: "/docs/troubleshooting" },
    ] },
    { heading: "Packages and source", body: "Three packages are public on npm. Each tarball contains its own README.", links: [
      { label: "@veilpass/sdk on npm", href: "https://www.npmjs.com/package/@veilpass/sdk" },
      { label: "@veilpass/server on npm", href: "https://www.npmjs.com/package/@veilpass/server" },
      { label: "@veilpass/shared on npm", href: "https://www.npmjs.com/package/@veilpass/shared" },
      { label: "Source on GitHub", href: "https://github.com/irham3/veilpass" },
      { label: "Release notes", href: "https://github.com/irham3/veilpass/releases" },
    ] },
  ]},
  quickstart: { title: "Quickstart", intro: "Run a working host on your machine, log in once on Stellar Testnet, then move the parts into your own app.", sections: [
    { heading: "Before you start", body: "Testnet XLM is free test money, so this costs nothing.", points: ["Node 22.12 or newer", "Docker, or any Postgres", "The Varial or xBull wallet extension, set to Stellar Testnet", "An account in that wallet with at least 1 Testnet XLM. The enrollment page can fill an empty one for you"], links: [{ label: "Get free Testnet XLM from Stellar Lab", href: "https://lab.stellar.org/account/fund" }] },
    { heading: "1. Run the host starter", body: "The host starter is a small Express server with everything a host needs. Its .env file is already set for the shared Testnet gate, and one command below adds a random SESSION_SECRET. The server stops with a list of problems if a setting is missing.", code: runStarter, language: "bash", links: [starterSource] },
    { heading: "2. Enroll this browser", body: "Open the enrollment page and follow it. Your wallet asks twice: once to share your address with VeilPass, once to sign a readable message. The message is not a transaction and moves no funds. Wait until the page says You are enrolled.", links: [{ label: "Enroll on Testnet", href: "https://login-testnet.veilpass.dev/dashboard/enroll" }, { label: "What each enrollment step does", href: "/docs/enrollment" }] },
    { heading: "3. Log in", body: "Open http://localhost:3000 and press Log in with VeilPass. When it works, the page shows Signed in as, followed by your private app ID. Log out and log in again: the ID is the same. If it shows an error code instead, look it up under Troubleshooting.", links: [{ label: "Troubleshooting", href: "/docs/troubleshooting" }] },
    { heading: "4. Install the packages", body: "From here on you work in your own app. Pin the versions in your lockfile.", code: install, language: "bash" },
    { heading: "5. Add the button to your app", body: "Your page needs only @veilpass/sdk. Your server uses @veilpass/server and @veilpass/shared, plus the packages listed in the package.json of the host starter. The SDK always calls POST /api/challenges and POST /api/verify on the same origin as your page, and those paths cannot be changed.", code: loginButton, language: "js" },
    { heading: "6. Add the two routes to your server", body: "Copy lib/store.mjs, lib/policy.mjs, lib/zk.mjs, lib/session.mjs and the proof folder from the host starter. They are files in that example, not package exports. lib/zk.mjs also needs lib/verify-queue.mjs, and the files read their settings through lib/env.mjs and lib/config.mjs. Then add the routes. The Server verifier page explains each part and has the code for the store and the session.", code: hostRoutes, language: "js", links: [{ label: "Server verifier", href: "/docs/server" }, starterSource] },
    { heading: "Settings your host needs", body: "These are the names the host starter uses in its .env file. In your own host the names are up to you. Use a separate DATABASE_URL and SESSION_SECRET for each network.", table: { head: ["Variable", "Meaning", "Testnet value"], rows: [
      ["HOST_ORIGIN", "Exact origin the host is served from, no path. HTTPS, except on localhost", "Your own, for example http://localhost:3000 in development"],
      ["LOGIN_ORIGIN", "The VeilPass login service for your network", "https://login-testnet.veilpass.dev"],
      ["GATE_ID", "Gate the person must pass", "premium-holder"],
      ["STELLAR_NETWORK", "TESTNET or PUBLIC. Required, there is no default", "TESTNET"],
      ["STELLAR_RPC_URL", "Soroban RPC endpoint. Required on PUBLIC", "Optional on Testnet"],
      ["VEILPASS_CONTRACT_ID", "Gate registry contract the host reads policy from", testnetContractId],
      ["VEILPASS_SOURCE_ACCOUNT", "Any funded account on the network. It only identifies the caller of a read and signs nothing", testnetSourceAccount],
      ["DATABASE_URL", "Postgres for challenges and nullifiers", "Your own"],
      ["SESSION_SECRET", "32 or more random characters that sign the session cookie", "Your own"],
      ["SESSION_HOURS", "How long a login lasts, 1 to 168. Your choice, not the proof expiry", "12"],
    ] } },
    { heading: "Which gate do I use", body: "Start with the shared gate. Another rule needs your own gate, and that means running the login service yourself.", table: { head: ["You want", "Use", "What you need"], rows: [
      ["To try VeilPass on Testnet", "premium-holder, the shared public gate. A wallet passes with at least 1 XLM", "Nothing to register"],
      ["To go live on Mainnet", "premium-holder on Mainnet, with the same rule", "Nothing to register. Use the Mainnet column under Testnet and Mainnet"],
      ["Another rule, such as an issued asset or a different balance", "Your own gate and login service", "This repository's Next.js app with Postgres, an issuer key and a gate owner key. See Configuration and Gate contract"],
    ] }, links: [{ label: "Testnet and Mainnet settings", href: "/docs/networks" }, { label: "Configuration", href: "/docs/configuration" }] },
    { heading: "Before production", body: "Test these cases on your own deployed origin. Also check that your logs and traces do not record the body of POST /api/verify.", points: ["A valid proof", "The wrong origin and the wrong gate", "An expired proof, an old root and an old epoch", "A revoked credential", "A used challenge, and the same proof sent twice at once", "An oversized body, the rate limit and the session cookie flags"] },
  ]},
  glossary: { title: "Glossary", intro: "The terms these docs use, in plain words.", sections: [
    { heading: "Who is involved", body: "A login has four parties. One operator runs both the issuer and the login service.", table: { head: ["Term", "Meaning"], rows: [
      ["Host", "Your app: the page with the login button and the server behind it"],
      ["Login service", "The VeilPass site that enrolls people and opens as the login window. Its address is the login origin"],
      ["Issuer", "The part of VeilPass that checks a wallet at enrollment and signs the credential. It is the only party that sees the wallet address"],
      ["Holder", "The person who enrolled. The docs also say visitor or user"],
    ] } },
    { heading: "What the visitor has", body: "All of this stays in the browser that enrolled.", table: { head: ["Term", "Meaning"], rows: [
      ["Enrollment", "The one-time check of a wallet. It ends with a credential saved in the browser"],
      ["Credential", "The pass. It is signed by the issuer, belongs to one gate and lasts 30 days"],
      ["Private app ID", "privateAppId in code. The ID your app gets for a visitor. It is the same at every login on your origin and different on any other"],
      ["Proof", "A zero-knowledge proof made in the browser. It convinces your server that the credential is valid without showing it"],
      ["Witness", "The path that places a credential in the gate's list. The login window fetches a fresh one before each proof"],
    ] } },
    { heading: "What your server checks", body: "The verifier compares these with values your server already trusts.", table: { head: ["Term", "Meaning"], rows: [
      ["Gate", "A rule with a name, such as premium-holder: at least 1 XLM. Your app chooses one gate"],
      ["Gate policy", "The gate's current state, read from the Stellar contract: its root and its epoch"],
      ["Credential root", "One value that stands for every valid credential of a gate. It changes when someone enrolls or is revoked"],
      ["Epoch", "The version number of a gate. Raising it ends every credential made before"],
      ["Origin", "Scheme, host and port of a site, such as https://app.example. A subdomain is another origin"],
      ["Challenge", "A random value your server issues for one login. It expires after five minutes"],
      ["Nullifier", "A one-time value inside each proof. Your server stores a digest of it, so the same proof cannot be used twice"],
      ["Public inputs", "The values sent next to the proof so that it can be checked. They are sensitive, so do not log them"],
      ["Verification key", "The file your server uses to check proofs. It belongs to one version of the circuit, the program that defines what a proof must show"],
    ] } },
  ]},
  troubleshooting: { title: "Troubleshooting", intro: "Find what you see, then the likely cause. The error reference lists every code.", sections: [
    { heading: "The login window", body: "These happen before a proof reaches your server.", table: { head: ["What you see", "Likely cause and fix"], rows: [
      ["POPUP_BLOCKED", "login() did not run directly from a click. Call it first in the click handler, before any await"],
      ["The login opens in a tab", "The browser is full screen. Browsers on a Mac then open a tab instead of a window. The login works the same way"],
      ["POPUP_CLOSED or TIMEOUT", "The person left, or the window showed a message they could not solve. Ask what it said. A challenge valid for more than ten minutes also ends here, so issue them for five"],
      ["The window asks to enroll", "This browser has no credential for the gate. A private window, another browser and another device each count as new"],
    ] } },
    { heading: "Every login fails", body: "A setting is wrong. The server log has a line proof_verification_rejected with a stage that narrows it down.", table: { head: ["Code", "Check"], rows: [
      ["ORIGIN_MISMATCH", "HOST_ORIGIN must equal the address in the browser, with the port and without a path. www and the bare domain are different origins"],
      ["GATE_MISMATCH", "The gateId in login() must equal the gate your server accepts"],
      ["PROOF_INVALID, stage credential_root_mismatch", "The host and the login service are on different networks or contracts, or your server caches the root. Take every value from one column under Testnet and Mainnet and read the root on each login"],
      ["PROOF_INVALID, stage precheck_rejected or consume_rejected", "The stored digest is not hashBytesToFieldHex of the raw challenge bytes, or the challenge is unknown because another database issued it"],
      ["PROOF_INVALID, stage cryptographic_proof_rejected", "The verification key or @aztec/bb.js does not match the circuit, or the public inputs are in the wrong order. Copy the proof folder again"],
      ["SERVICE_UNAVAILABLE", "The SDK message names the route and the HTTP status. Common causes are an unreachable database or RPC, and an error body without requestId"],
    ] }, links: [{ label: "Testnet and Mainnet settings", href: "/docs/networks" }, { label: "Error reference", href: "/docs/errors" }] },
    { heading: "Only some people fail", body: "The setup works, and something about that person's pass changed.", table: { head: ["What you see", "Likely cause and fix"], rows: [
      ["CREDENTIAL_EXPIRED", "The pass is older than 30 days. Enrolling again with the same wallet in the same browser keeps the ID"],
      ["The window says the credential stopped working", "The same wallet enrolled again somewhere else, which ends the older pass, or the operator revoked it"],
      ["STALE_EPOCH", "The gate moved to a new epoch. The person enrolls again"],
      ["A returning person has a new ID", "They cleared site data, or use another browser, device or wallet. See Identity semantics"],
    ] }, links: [{ label: "Identity semantics", href: "/docs/identity" }] },
    { heading: "Does the visitor open the wallet at every login?", body: "No. The wallet is used at enrollment only. Logins use the credential saved in the browser until it expires after 30 days." },
    { heading: "What if someone sells the asset after enrolling?", body: "They can still log in until the pass expires, unless the gate operator revokes it. If that matters to you, do not rely on VeilPass alone." },
    { heading: "Can two apps compare their IDs?", body: "The IDs alone do not show that two accounts share a wallet. Two apps can still compare IP addresses, login times or browser fingerprints." },
    { heading: "Can I develop on localhost?", body: "Yes. HTTP is accepted on localhost only. Every other host needs HTTPS. The ID you get on localhost differs from the one in production, because the origin is different." },
    { heading: "Still stuck", body: "Open an issue with the error code, the requestId and the stage from your log. Leave out proofs, public inputs, private app IDs and wallet addresses.", links: [{ label: "Open an issue on GitHub", href: "https://github.com/irham3/veilpass/issues/new" }] },
  ]},
  upgrading: { title: "Upgrading", intro: "What to change when you move a host to a newer version. The changelog has the full list.", sections: [
    { heading: "Every upgrade", body: "Read the notes for each version between yours and the new one, then try a login on Testnet before you deploy to Mainnet.", points: ["Pin exact versions of the VeilPass packages", "Move @veilpass/sdk, @veilpass/server and @veilpass/shared together when the minor version changes", "Replace the three files in proof/ together, and only when the notes say so", "Compare your copies of the host starter files with the new ones"], links: [{ label: "Changelog", href: "https://github.com/irham3/veilpass/blob/master/CHANGELOG.md" }] },
    { heading: "From 0.4.x to 0.5", body: "The packages exchange the same payloads, so the browser and the server can move one at a time.", points: ["resolveStellarNetwork has no default. Pass TESTNET or PUBLIC, or it throws", "login.veilpass.dev is now Mainnet. A Testnet host must set its login origin to https://login-testnet.veilpass.dev, and its people enroll there once more"] },
    { heading: "From 0.3.x to 0.4", body: "This release changed the circuit, so 0.3.x and 0.4 do not work together.", points: ["Replace veilpass_membership.json, veilpass_membership.vk and manifest.json in proof/", "Everyone enrolls again and gets a new private app ID once. Plan how existing accounts move over", "The verifier returns CHALLENGE_EXPIRED where it returned CREDENTIAL_EXPIRED", "A bad loginOrigin or timeoutMs throws INVALID_OPTIONS"] },
    { heading: "From 0.2.x to 0.3", body: "The payload changed. Move all three packages and the files in proof/ in one deployment.", points: ["credentialCommitment and revocationHash are gone from the public inputs", "GatePolicy.isRevoked is gone. A revoked credential is no longer under the gate's root", "Issue challenges for ten minutes at most. Five is the recommended value"] },
  ]},
};
