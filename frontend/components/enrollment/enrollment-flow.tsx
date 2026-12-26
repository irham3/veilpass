"use client";

import { CheckIcon } from "@phosphor-icons/react/Check";
import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { CopyIcon } from "@phosphor-icons/react/Copy";
import { Asset, Horizon, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { useRouter } from "next/navigation";
import { type ReactNode, type RefObject, useEffect, useRef, useState } from "react";

import { PunchCard } from "@/components/ticket/punch-card";
import { publicAppLinks, type AppLinks } from "@/lib/public-app-links";
import { fetchOrExplain } from "@/lib/fetch-or-explain";
import { defaultGateId } from "@/lib/gate";
import { friendbotUrl, requestTestnetXlm } from "@/lib/stellar/friendbot";
import { stellarNetwork } from "@/lib/stellar/network";
import { type EnrollmentWallet, enrollmentWallets } from "@/lib/stellar/wallets";
import { chooseSecret, walletTagFor, type SecretChoice } from "@/packages/credential/src/renewal";
import { issuedCredentialSchema } from "@/packages/credential/src/schema";
import { assertCredentialStorageWritable, loadCredential, requestPersistentStorage, saveCredential } from "@/packages/credential/src/store";
import { createCredentialSecrets, warmProver } from "@/packages/proof/src/noir";

const horizon = new Horizon.Server(stellarNetwork.horizonUrl);
const faucetUrl = friendbotUrl(stellarNetwork);

type AssetRule = { type: "native" | "credit"; code: string; issuer?: string; minimum: number };
type Eligibility = { eligible?: boolean; hasTrustline?: boolean };
type ApiError = { error?: string; requestId?: string };
type ClaimChallenge = { challengeId: string; message: string };
type EnrollmentPhase = "ready" | "connecting" | "checking" | "preparing" | "signing" | "issuing" | "saving" | "complete";
type OverwriteAnswer = "keep-id" | "new-id" | "cancel";
type OverwritePrompt = { choice: Extract<SecretChoice, { kind: "ask-different" | "ask-unknown" }>; currentTag: string; resolve: (answer: OverwriteAnswer) => void };

function phaseStep(phase: EnrollmentPhase) {
  if (phase === "connecting") return 0;
  if (phase === "checking" || phase === "preparing") return 1;
  if (phase === "signing") return 2;
  if (phase === "issuing" || phase === "saving" || phase === "complete") return 3;
  return -1;
}

export function enrollmentButtonLabel(input: { complete: boolean; busy: boolean; phase: EnrollmentPhase; usesNativeXlm: boolean; walletName: string }) {
  if (input.complete) return "Credential enrolled";
  if (!input.busy) return input.usesNativeXlm ? `Connect ${input.walletName} and enroll` : "Enroll this wallet";
  if (input.phase === "connecting") return `Waiting for ${input.walletName}…`;
  if (input.phase === "signing") return `Approve the message in ${input.walletName}…`;
  if (input.phase === "issuing" || input.phase === "saving") return "Finishing enrollment…";
  return "Checking wallet…";
}

async function withTimeout<T>(promise: Promise<T>, milliseconds: number, message: string): Promise<T> {
  let timeoutId!: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(message)), milliseconds);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timeoutId);
  }
}

export function walletMissingMessage(walletName: string): string {
  return `${walletName} was not found. Install or unlock ${walletName}, then try again.`;
}

export function enrollmentIssueMessage(walletName: string, error?: string, requestId?: string): string {
  if (error === "CHALLENGE_SPENT") return `This enrollment request has expired or was already used. Connect ${walletName} again to create a fresh request.`;
  if (error === "ORIGIN_MISMATCH") return "This enrollment page was opened from an untrusted origin. Return to VeilPass and try again.";
  if (error === "PROOF_INVALID") return `The enrollment signature did not match the selected ${walletName} account. Keep the same ${stellarNetwork.label} account selected, then connect again.`;
  if (error === "RATE_LIMITED") return "The daily enrollment limit for this wallet or gate has been reached. Nothing was enrolled. Try again tomorrow.";
  if (error === "SERVICE_UNAVAILABLE") return `VeilPass could not finish enrollment right now. Your wallet was not enrolled and no funds were moved. Wait a moment, then connect ${walletName} again.${requestId ? ` Support reference: ${requestId}.` : ""}`;
  return `VeilPass could not finish enrollment. Connect ${walletName} again to create a fresh request.`;
}

async function responseJson<T>(response: Response): Promise<T | null> {
  return response.json().catch(() => null) as Promise<T | null>;
}

function assertExpectedSigner(walletName: string, expectedAddress: string, signerAddress?: string) {
  if (!signerAddress || signerAddress !== expectedAddress) {
    throw new Error(`${walletName} signed with a different account. Select the same ${stellarNetwork.label} account and connect again.`);
  }
}

export function EnrollmentFlow({ assetRule, returnTo, links = publicAppLinks, children }: { assetRule: AssetRule; returnTo?: string; links?: AppLinks; children?: ReactNode }) {
  const router = useRouter();
  const [wallet, setWallet] = useState<EnrollmentWallet>(enrollmentWallets[0]);
  const [disclosed, setDisclosed] = useState(false);
  const [status, setStatus] = useState("Not started");
  const [complete, setComplete] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState<"prepare" | "enroll" | null>(null);
  const [phase, setPhase] = useState<EnrollmentPhase>("ready");
  const [walletLabel, setWalletLabel] = useState<string | null>(null);
  const [addressToFund, setAddressToFund] = useState<string | null>(null);
  const [alreadyEnrolled, setAlreadyEnrolled] = useState(false);
  const [storagePersisted, setStoragePersisted] = useState<boolean | null>(null);
  const [overwritePrompt, setOverwritePrompt] = useState<OverwritePrompt | null>(null);
  const overwriteCancelRef = useRef<HTMLButtonElement>(null);
  const usesNativeXlm = assetRule.type === "native";
  // The faucet mints a Testnet fixture. On Mainnet the holder must already own the configured asset.
  const offersDemoAsset = !usesNativeXlm && !stellarNetwork.isMainnet;

  useEffect(() => {
    let active = true;
    // Unreadable storage is reported when enrollment tries to save, so here it only means "not enrolled".
    void loadCredential(defaultGateId).then((credential) => {
      if (active && credential && Date.parse(credential.expiresAt) > Date.now()) setAlreadyEnrolled(true);
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  // The prompt appears mid-flow, after the wallet connected. Focus lands on Cancel, the choice that changes nothing.
  useEffect(() => {
    if (overwritePrompt) overwriteCancelRef.current?.focus();
  }, [overwritePrompt]);

  function askAboutExistingCredential(choice: OverwritePrompt["choice"], currentTag: string) {
    return new Promise<OverwriteAnswer>((resolve) => setOverwritePrompt({ choice, currentTag, resolve }));
  }

  function answerOverwritePrompt(answer: OverwriteAnswer) {
    overwritePrompt?.resolve(answer);
    setOverwritePrompt(null);
  }

  /** Keeps the stored secret when the same wallet renews, so every app keeps seeing the same private ID. */
  async function secretToReuse(address: string): Promise<{ subjectSecret: string } | undefined> {
    const existing = await loadCredential(defaultGateId).catch(() => null);
    const choice = chooseSecret(existing, address);
    if (choice.kind === "reuse") return { subjectSecret: choice.subjectSecret };
    if (choice.kind === "new" || !existing) return undefined;
    setStatus("This browser already holds a credential. Choose what happens to it.");
    const answer = await askAboutExistingCredential(choice, walletTagFor(address));
    if (answer === "cancel") throw new Error("Enrollment cancelled. The credential in this browser is unchanged.");
    return answer === "keep-id" ? { subjectSecret: existing.subjectSecret } : undefined;
  }

  async function copyAssetDetails() {
    try {
      await navigator.clipboard.writeText(`${assetRule.code}:${assetRule.issuer}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1_500);
    } catch {
      setCopied(false);
    }
  }

  /** Runs before any wallet prompt: a browser that cannot keep the credential must not spend a signature, a leaf and a root publication. */
  async function ensureStorageReady() {
    setStatus("Checking that this browser can keep the credential.");
    const persisted = await requestPersistentStorage();
    try {
      await assertCredentialStorageWritable();
    } catch {
      throw new Error("This browser will not let VeilPass save a credential here. It may be a private window, or site data may be blocked. Nothing was issued. Allow site data for this site or use a normal window, then try again.");
    }
    setStoragePersisted(persisted);
  }

  async function connectWallet() {
    setPhase("connecting");
    setStatus(`Waiting for ${wallet.name}. Approve the connection request, or open the extension from your browser toolbar if no window appears.`);
    const available = await withTimeout(wallet.isAvailable(), 10_000, `${wallet.name} did not respond. Open or unlock the extension, then try again.`);
    if (!available) throw new Error(walletMissingMessage(wallet.name));
    const access = await withTimeout(wallet.getAddress(), 60_000, `${wallet.name} did not return an account. Open the extension, finish or cancel the pending request, then try again.`);
    if (access.error || !access.address) throw new Error("Wallet access was rejected.");
    setWalletLabel(walletTagFor(access.address));
    setPhase("checking");
    setStatus(`Wallet connected. Confirming Stellar ${stellarNetwork.label} and the required balance.`);
    if (wallet.getNetwork) {
      const network = await withTimeout(wallet.getNetwork(), 10_000, `${wallet.name} did not report its network. Reopen the extension and confirm Stellar ${stellarNetwork.label}.`);
      if (network.error || network.networkPassphrase !== stellarNetwork.passphrase) throw new Error(`Switch ${wallet.name} to Stellar ${stellarNetwork.label}, then try again.`);
    }
    return access.address;
  }

  async function readEligibility(address: string) {
    const response = await fetchOrExplain("/api/enrollment/eligibility", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
    const eligibility = await responseJson<Eligibility>(response);
    if (!response.ok || !eligibility) throw new Error(`VeilPass could not check this ${stellarNetwork.label} wallet. Try again in a moment.`);
    return eligibility;
  }

  async function createTrustline(address: string) {
    setStatus(`Approve the ${assetRule.code} trustline in ${wallet.name}`);
    const account = await horizon.loadAccount(address);
    const transaction = new TransactionBuilder(account, { fee: "100", networkPassphrase: stellarNetwork.passphrase })
      .addOperation(Operation.changeTrust({ asset: new Asset(assetRule.code, assetRule.issuer) }))
      .setTimeout(180)
      .build();
    const signed = await wallet.signTransaction(transaction.toXDR(), address);
    if (signed.error || !signed.signedTxXdr) throw new Error("Trustline approval was rejected.");
    setStatus(`Publishing the ${stellarNetwork.label} trustline`);
    await horizon.submitTransaction(TransactionBuilder.fromXDR(signed.signedTxXdr, stellarNetwork.passphrase));
  }

  async function waitForEligibility(address: string) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const eligibility = await readEligibility(address);
      if (eligibility.eligible) return true;
      await new Promise((resolve) => window.setTimeout(resolve, 1_500));
    }
    return false;
  }

  async function completeEnrollment(address: string) {
    setPhase("preparing");
    const reuse = await secretToReuse(address);
    setStatus(reuse ? "Wallet is eligible. Renewing the credential in this browser and keeping your private IDs." : "Wallet is eligible. Creating a credential secret locally in this browser.");
    const { subjectSecret, credentialSalt, commitment } = await createCredentialSecrets(reuse);
    setStatus("Creating a fresh one-time enrollment request.");
    const challengeResponse = await fetchOrExplain("/api/enrollment/challenge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, gateId: defaultGateId }) });
    const challenge = await responseJson<{ challengeId: string; message: string; gateId: string } & ApiError>(challengeResponse);
    if (!challengeResponse.ok || !challenge) {
      if (challenge?.error === "NOT_ELIGIBLE") throw new Error(usesNativeXlm
        ? `The active ${wallet.name} account needs at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}.`
        : `The active ${wallet.name} account needs at least ${assetRule.minimum} ${assetRule.code}. Select “Prepare demo wallet” to set up the ${stellarNetwork.label} fixture.`);
      throw new Error("Enrollment issuer is not configured. Try again in a moment.");
    }
    setPhase("signing");
    setStatus(`${wallet.name} needs one more approval. Review and sign the enrollment message; this is not a transaction and cannot move funds.`);
    const signed = await withTimeout(wallet.signMessage(challenge.message, address), 90_000, `The signature request timed out. Open ${wallet.name}, cancel any old request, then connect again for a fresh challenge.`);
    if (signed.error || !signed.signedMessage) throw new Error("Enrollment message signing was rejected.");
    assertExpectedSigner(wallet.name, address, signed.signerAddress);
    setPhase("issuing");
    setStatus(`Signature approved. VeilPass is issuing the credential and updating the ${stellarNetwork.label} gate.`);
    const issueResponse = await fetchOrExplain("/api/enrollment/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.challengeId, address, message: challenge.message, gateId: challenge.gateId, signature: signed.signedMessage, commitment }),
    });
    if (!issueResponse.ok) {
      const errorBody = await responseJson<ApiError>(issueResponse);
      throw new Error(enrollmentIssueMessage(wallet.name, errorBody?.error, errorBody?.requestId));
    }
    const issued = issuedCredentialSchema.safeParse(await responseJson<unknown>(issueResponse));
    if (!issued.success) throw new Error("Issuer returned an unexpected response shape. Try again in a moment.");
    setPhase("saving");
    setStatus("Credential issued. Saving it only in this browser.");
    await saveCredential({ ...issued.data, subjectSecret, credentialSalt, walletTag: walletTagFor(address), storedAt: new Date().toISOString() });
    // A login usually follows, and its first proof in this browser would otherwise wait for a long download.
    warmProver();
    setComplete(true);
    setPhase("complete");
    if (returnTo) {
      setStatus("Credential stored. Returning to private login…");
      window.setTimeout(() => router.replace(returnTo), 500);
    } else {
      setStatus("Credential stored in this browser");
    }
  }

  async function runEnrollment(steps: () => Promise<void>) {
    setBusyAction("enroll");
    setIssue(null);
    try {
      await steps();
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Enrollment failed.");
      setStatus("Stopped. The message below says what to do.");
    } finally {
      setBusyAction(null);
    }
  }

  async function enrollExistingWallet() {
    setAddressToFund(null);
    await ensureStorageReady();
    const address = await connectWallet();
    setPhase("checking");
    setStatus(`Checking this wallet for at least ${assetRule.minimum} ${assetRule.code} on Stellar ${stellarNetwork.label}.`);
    if ((await readEligibility(address)).eligible) return completeEnrollment(address);
    if (!usesNativeXlm) throw new Error(`This wallet does not yet have ${assetRule.minimum} ${assetRule.code}. ${offersDemoAsset ? "Select “Prepare demo wallet” — no swap or purchase is required." : "Use a wallet that already holds it, then try again."}`);
    const shortfall = `This wallet needs at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}.`;
    if (!faucetUrl) throw new Error(`${shortfall} Add XLM to it, then try again.`);
    setAddressToFund(address);
    throw new Error(`${shortfall} You can get free test XLM here. Friendbot, Stellar’s faucet, will see the wallet address.`);
  }

  async function fundAndEnroll(url: string, address: string) {
    setPhase("checking");
    setStatus("Asking Friendbot for free test XLM.");
    await requestTestnetXlm(url, address);
    // Friendbot refuses a wallet it has just funded, so a later retry must not go through it again.
    setAddressToFund(null);
    setStatus("Friendbot sent the test XLM. Waiting for the balance to appear.");
    if (!(await waitForEligibility(address))) throw new Error(`Friendbot sent the test XLM, but the balance has not appeared yet. Wait a moment, then select “Connect ${wallet.name} and enroll”.`);
    await completeEnrollment(address);
  }

  async function prepareDemoWallet() {
    try {
      setIssue(null);
      await ensureStorageReady();
      const address = await connectWallet();
      setPhase("checking");
      setStatus(`Checking this wallet for at least ${assetRule.minimum} ${assetRule.code} on Stellar ${stellarNetwork.label}.`);
      let eligibility = await readEligibility(address);
      if (eligibility.eligible) {
        await completeEnrollment(address);
        return;
      }
      if (!eligibility.hasTrustline) {
        await createTrustline(address);
        setStatus(`Confirming the ${stellarNetwork.label} trustline`);
        for (let attempt = 0; attempt < 5; attempt += 1) {
          eligibility = await readEligibility(address);
          if (eligibility.hasTrustline) break;
          await new Promise((resolve) => window.setTimeout(resolve, 1_000));
        }
        if (!eligibility.hasTrustline) throw new Error(`The ${assetRule.code} trustline is still being indexed by ${stellarNetwork.label}. Wait a moment, then select “Prepare demo wallet” again.`);
      }

      setStatus("Creating a wallet-bound demo claim");
      const challengeResponse = await fetchOrExplain("/api/demo-asset/challenge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
      const challenge = await responseJson<ClaimChallenge & ApiError>(challengeResponse);
      if (!challengeResponse.ok || !challenge) {
        if (challenge?.error === "ASSET_CLAIMED") {
          if (await waitForEligibility(address)) {
            await completeEnrollment(address);
            return;
          }
          throw new Error(`This wallet has already used its one-time ${assetRule.code} ${stellarNetwork.label} setup. If you removed the asset, add the same custom asset again and contact the demo operator.`);
        }
        if (challenge?.error === "ASSET_TRUSTLINE_REQUIRED") throw new Error(`${wallet.name} did not publish the ${assetRule.code} trustline yet. Wait a moment, then try again.`);
        throw new Error("The demo asset service is temporarily unavailable. Try again in a moment.");
      }

      setStatus(`Approve the one-time ${stellarNetwork.label} claim in ${wallet.name}`);
      const signed = await wallet.signMessage(challenge.message, address);
      if (signed.error || !signed.signedMessage) throw new Error("Demo asset claim signing was rejected.");
      assertExpectedSigner(wallet.name, address, signed.signerAddress);
      setStatus(`Issuing ${assetRule.minimum} ${assetRule.code} on ${stellarNetwork.label}`);
      const issueResponse = await fetchOrExplain("/api/demo-asset/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, address, message: challenge.message, signature: signed.signedMessage }),
      });
      const issuance = await responseJson<{ ok?: boolean } & ApiError>(issueResponse);
      if (!issueResponse.ok || !issuance?.ok) {
        if (issuance?.error === "ASSET_CLAIMED" && await waitForEligibility(address)) {
          await completeEnrollment(address);
          return;
        }
        if (issuance?.error === "RATE_LIMITED") throw new Error(`The ${stellarNetwork.label} demo wallet limit has been reached. Try again tomorrow or contact the demo operator.`);
        throw new Error("The demo asset could not be issued safely. Wait a moment and check the wallet again before retrying.");
      }
      setStatus(`Waiting for ${stellarNetwork.label} to index the demo balance`);
      if (!(await waitForEligibility(address))) throw new Error(`The demo balance was sent but ${stellarNetwork.label} has not indexed it yet. Wait a moment, then select “I already have ${assetRule.code} — enroll”.`);
      await completeEnrollment(address);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Demo wallet setup failed.");
      setStatus("Stopped. The message below says what to do.");
    } finally {
      setBusyAction(null);
    }
  }

  const disabled = !disclosed || complete || busyAction !== null;
  const activeStep = phaseStep(phase);
  const enrollLabel = enrollmentButtonLabel({ complete, busy: busyAction === "enroll", phase, usesNativeXlm, walletName: wallet.name });

  const ruleText = usesNativeXlm
    ? `A wallet with at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}. No swap, purchase or custom asset.`
    : !offersDemoAsset
      ? `A wallet that already holds at least ${assetRule.minimum} ${assetRule.code} on Stellar ${stellarNetwork.label}. VeilPass does not issue or sell this asset.`
      : `At least ${assetRule.minimum} ${assetRule.code}, a free ${stellarNetwork.label} asset made for this demo. “Prepare demo wallet” sets it up for you.`;
  const started = phase !== "ready";
  const punched = phase === "complete" || (alreadyEnrolled && !started) ? 4 : Math.max(activeStep, 0);
  const spinner = <CircleNotchIcon aria-hidden="true" className="spin" />;

  return (
    <>
      <div className="enroll-say">
        {children}

        {alreadyEnrolled && !started ? (
          <section aria-labelledby="already-title" className="panel">
            <h2 id="already-title">This browser is already enrolled</h2>
            <p>You can skip this page. Come back when the credential is about to expire. Enrolling again with the same wallet keeps your private IDs.</p>
            <NextApps returnTo={returnTo} links={links} />
          </section>
        ) : null}

        <div><p><b>You need</b></p><p>{ruleText}</p></div>
        {!usesNativeXlm ? (
          <div className="row">
            <p className="asset">{assetRule.code}:{assetRule.issuer}</p>
            <button type="button" className="link" onClick={copyAssetDetails}>{copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />} {copied ? "Copied" : "Copy asset"}</button>
          </div>
        ) : null}

        <fieldset className="wallets" disabled={busyAction !== null || complete}>
          <legend>Your wallet</legend>
          {enrollmentWallets.map((option) => (
            <label key={option.id}>
              <input type="radio" name="wallet" value={option.id} checked={option.id === wallet.id} onChange={() => { setWallet(option); setIssue(null); setAddressToFund(null); }} />
              {option.name}
            </label>
          ))}
        </fieldset>

        <label className="agree">
          <input type="checkbox" checked={disclosed} onChange={(event) => setDisclosed(event.target.checked)} />
          <span>I understand that VeilPass sees my wallet address and balance during enrollment. The apps I log in to do not. This does not hide my IP address or other network activity.</span>
        </label>

        <div className="row">
          {offersDemoAsset ? <button type="button" className="btn" disabled={disabled} aria-busy={busyAction === "prepare"} onClick={() => { setBusyAction("prepare"); void prepareDemoWallet(); }}>{complete ? "Enrolled" : busyAction === "prepare" ? `Preparing ${stellarNetwork.label} wallet…` : "Prepare demo wallet"}{busyAction === "prepare" ? spinner : null}</button> : null}
          <button type="button" className={offersDemoAsset ? "btn ghost" : "btn"} disabled={disabled} aria-busy={busyAction === "enroll"} aria-describedby={!disclosed ? "enrollment-button-help" : undefined} onClick={() => void runEnrollment(enrollExistingWallet)}>{enrollLabel}{busyAction === "enroll" ? spinner : null}</button>
          {!disclosed ? <p id="enrollment-button-help" className="fine">Tick the box first.</p> : null}
        </div>

        <p role="status" aria-live="polite" className={started ? "" : "sr-only"}>{status}</p>
        {walletLabel ? <p className="asset">{walletLabel}</p> : null}

        {overwritePrompt ? <OverwriteConfirmation prompt={overwritePrompt} cancelRef={overwriteCancelRef} onAnswer={answerOverwritePrompt} /> : null}

        {issue ? (
          <div role="alert" className="panel warn">
            <p><b>Enrollment could not continue</b></p>
            <p>{issue}</p>
            {issue === walletMissingMessage(wallet.name) ? <a href={wallet.installUrl} target="_blank" rel="noreferrer" className="link">Install or download {wallet.name}</a> : null}
            {faucetUrl && addressToFund ? <button type="button" className="btn dark" onClick={() => void runEnrollment(() => fundAndEnroll(faucetUrl, addressToFund))}>Get free test XLM and enroll</button> : null}
          </div>
        ) : null}

        {complete && !returnTo ? (
          <section aria-labelledby="complete-title" className="panel">
            <h2 id="complete-title">You are enrolled</h2>
            <p>Log in to App A next, then App B, and compare the ID each one gives you. Clearing this site&apos;s data removes the credential. You would then need to enroll again, and apps would see new IDs.</p>
            {storagePersisted === false ? <p>Your browser may delete this credential if it runs low on space. If login asks you to enroll again, use the same wallet and your private IDs stay the same.</p> : null}
            <NextApps links={links} />
          </section>
        ) : null}
      </div>
      <PunchCard done={punched} active={activeStep} />
    </>
  );
}

function OverwriteConfirmation({ prompt, cancelRef, onAnswer }: { prompt: OverwritePrompt; cancelRef: RefObject<HTMLButtonElement | null>; onAnswer: (answer: OverwriteAnswer) => void }) {
  const different = prompt.choice.kind === "ask-different";
  return (
    <section role="alert" aria-labelledby="overwrite-title" className="panel warn">
      <h2 id="overwrite-title">{different ? "Replace the credential in this browser?" : "Is this the same wallet as before?"}</h2>
      <p>
        {prompt.choice.kind === "ask-different"
          ? `This browser holds a credential for wallet ${prompt.choice.existingTag}. Enrolling ${prompt.currentTag} replaces it, and every app will see a new private ID for you. The old ID stops working here.`
          : "This browser already holds a credential from an earlier enrollment. If it is the same wallet, you keep your private ID in every app. If it is a different wallet, you get a new ID and the old one stops working here."}
      </p>
      <div className="row">
        {different ? (
          <button type="button" className="link" onClick={() => onAnswer("new-id")}>Replace it</button>
        ) : (
          <>
            <button type="button" className="link" onClick={() => onAnswer("keep-id")}>Same wallet, keep my ID</button>
            <button type="button" className="link" onClick={() => onAnswer("new-id")}>Different wallet, new ID</button>
          </>
        )}
        <button ref={cancelRef} type="button" className="btn dark" onClick={() => onAnswer("cancel")}>Cancel</button>
      </div>
    </section>
  );
}

function NextApps({ returnTo, links }: { returnTo?: string; links: AppLinks }) {
  if (returnTo) return <a className="btn dark" href={returnTo}>Continue to login</a>;
  return (
    <div className="row">
      <a className="btn dark" href={links.appA}>Continue to App A</a>
      <a className="btn ghost" href={links.appB}>Continue to App B</a>
    </div>
  );
}
