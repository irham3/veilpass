"use client";

import { CheckIcon } from "@phosphor-icons/react/Check";
import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { CopyIcon } from "@phosphor-icons/react/Copy";
import { getNetworkDetails, isConnected, requestAccess, signMessage, signTransaction } from "@stellar/freighter-api";
import { Asset, Horizon, Operation, TransactionBuilder } from "@stellar/stellar-sdk";
import { useRouter } from "next/navigation";
import { type RefObject, useEffect, useRef, useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { publicAppLinks } from "@/lib/public-app-links";
import { defaultGateId } from "@/lib/gate";
import { stellarNetwork } from "@/lib/stellar/network";
import { chooseSecret, walletTagFor, type SecretChoice } from "@/packages/credential/src/renewal";
import { issuedCredentialSchema } from "@/packages/credential/src/schema";
import { assertCredentialStorageWritable, loadCredential, requestPersistentStorage, saveCredential } from "@/packages/credential/src/store";
import { createCredentialSecrets } from "@/packages/proof/src/noir";

const horizon = new Horizon.Server(stellarNetwork.horizonUrl);
export const FREIGHTER_INSTALL_URL = "https://freighter.app/";

type AssetRule = { type: "native" | "credit"; code: string; issuer?: string; minimum: number };
type Eligibility = { eligible?: boolean; hasTrustline?: boolean };
type ApiError = { error?: string; requestId?: string };
type ClaimChallenge = { challengeId: string; message: string };
type EnrollmentPhase = "ready" | "connecting" | "checking" | "preparing" | "signing" | "issuing" | "saving" | "complete";
type OverwriteAnswer = "keep-id" | "new-id" | "cancel";
type OverwritePrompt = { choice: Extract<SecretChoice, { kind: "ask-different" | "ask-unknown" }>; resolve: (answer: OverwriteAnswer) => void };

const enrollmentSteps = [
  { label: "Connect Freighter", detail: "First prompt: share your address with VeilPass" },
  { label: "Check the wallet", detail: `VeilPass confirms ${stellarNetwork.label} and the balance` },
  { label: "Sign a message", detail: "Second prompt: not a transaction, moves no funds" },
  { label: "Save the credential", detail: "It is stored only in this browser" },
] as const;

function phaseStep(phase: EnrollmentPhase) {
  if (phase === "connecting") return 0;
  if (phase === "checking" || phase === "preparing") return 1;
  if (phase === "signing") return 2;
  if (phase === "issuing" || phase === "saving" || phase === "complete") return 3;
  return -1;
}

export function enrollmentButtonLabel(input: { complete: boolean; busy: boolean; phase: EnrollmentPhase; usesNativeXlm: boolean }) {
  if (input.complete) return "Credential enrolled";
  if (!input.busy) return input.usesNativeXlm ? "Connect Freighter and enroll" : "Enroll this wallet";
  if (input.phase === "connecting") return "Waiting for Freighter…";
  if (input.phase === "signing") return "Approve the message in Freighter…";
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

export function isFreighterMissing(message: string): boolean {
  return /freighter was not found/i.test(message);
}

export function enrollmentIssueMessage(error?: string, requestId?: string): string {
  if (error === "CHALLENGE_SPENT") return "This enrollment request has expired or was already used. Connect Freighter again to create a fresh request.";
  if (error === "ORIGIN_MISMATCH") return "This enrollment page was opened from an untrusted origin. Return to VeilPass and try again.";
  if (error === "PROOF_INVALID") return `The enrollment signature did not match the selected Freighter account. Keep the same ${stellarNetwork.label} account selected, then connect again.`;
  if (error === "RATE_LIMITED") return "The daily enrollment limit for this wallet or gate has been reached. Nothing was enrolled. Try again tomorrow.";
  if (error === "SERVICE_UNAVAILABLE") return `VeilPass could not finish enrollment right now. Your wallet was not enrolled and no funds were moved. Wait a moment, then connect Freighter again.${requestId ? ` Support reference: ${requestId}.` : ""}`;
  return "VeilPass could not finish enrollment. Connect Freighter again to create a fresh request.";
}

async function responseJson<T>(response: Response): Promise<T | null> {
  return response.json().catch(() => null) as Promise<T | null>;
}

function signedMessageText(signedMessage: string | Buffer) {
  return typeof signedMessage === "string" ? signedMessage : signedMessage.toString("base64");
}

function assertExpectedSigner(expectedAddress: string, signerAddress: string) {
  if (!signerAddress || signerAddress !== expectedAddress) {
    throw new Error(`Freighter signed with a different account. Select the same ${stellarNetwork.label} account and connect again.`);
  }
}

export function EnrollmentFlow({ assetRule, returnTo }: { assetRule: AssetRule; returnTo?: string }) {
  const router = useRouter();
  const [disclosed, setDisclosed] = useState(false);
  const [status, setStatus] = useState("Not started");
  const [complete, setComplete] = useState(false);
  const [issue, setIssue] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState<"prepare" | "enroll" | null>(null);
  const [phase, setPhase] = useState<EnrollmentPhase>("ready");
  const [walletLabel, setWalletLabel] = useState<string | null>(null);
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

  function askAboutExistingCredential(choice: OverwritePrompt["choice"]) {
    return new Promise<OverwriteAnswer>((resolve) => setOverwritePrompt({ choice, resolve }));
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
    const answer = await askAboutExistingCredential(choice);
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
    setStatus("Waiting for Freighter. Approve the connection request, or open the extension from your browser toolbar if no window appears.");
    const connection = await withTimeout(isConnected(), 10_000, "Freighter did not respond. Open or unlock the extension, then try again.");
    if (!connection.isConnected || connection.error) throw new Error("Freighter was not found. Install or unlock Freighter, then try again.");
    const access = await withTimeout(requestAccess(), 60_000, "Freighter did not return an account. Open the extension, finish or cancel the pending request, then try again.");
    if (access.error || !access.address) throw new Error("Wallet access was rejected.");
    setWalletLabel(`${access.address.slice(0, 6)}…${access.address.slice(-6)}`);
    setPhase("checking");
    setStatus(`Wallet connected. Confirming Stellar ${stellarNetwork.label} and the required balance.`);
    const network = await withTimeout(getNetworkDetails(), 10_000, `Freighter did not report its network. Reopen the extension and confirm Stellar ${stellarNetwork.label}.`);
    if (network.error || network.networkPassphrase !== stellarNetwork.passphrase) throw new Error(`Switch Freighter to Stellar ${stellarNetwork.label}, then try again.`);
    return access.address;
  }

  async function readEligibility(address: string) {
    const response = await fetch("/api/enrollment/eligibility", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
    const eligibility = await responseJson<Eligibility>(response);
    if (!response.ok || !eligibility) throw new Error(`VeilPass could not check this ${stellarNetwork.label} wallet. Try again in a moment.`);
    return eligibility;
  }

  async function createTrustline(address: string) {
    setStatus(`Approve the ${assetRule.code} trustline in Freighter`);
    const account = await horizon.loadAccount(address);
    const transaction = new TransactionBuilder(account, { fee: "100", networkPassphrase: stellarNetwork.passphrase })
      .addOperation(Operation.changeTrust({ asset: new Asset(assetRule.code, assetRule.issuer) }))
      .setTimeout(180)
      .build();
    const signed = await signTransaction(transaction.toXDR(), { networkPassphrase: stellarNetwork.passphrase, address });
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
    const challengeResponse = await fetch("/api/enrollment/challenge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address, gateId: defaultGateId }) });
    const challenge = await responseJson<{ challengeId: string; message: string; gateId: string } & ApiError>(challengeResponse);
    if (!challengeResponse.ok || !challenge) {
      if (challenge?.error === "NOT_ELIGIBLE") throw new Error(usesNativeXlm
        ? `The active Freighter account needs at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}.`
        : `The active Freighter account needs at least ${assetRule.minimum} ${assetRule.code}. Select “Prepare demo wallet” to set up the ${stellarNetwork.label} fixture.`);
      throw new Error("Enrollment issuer is not configured. Try again in a moment.");
    }
    setPhase("signing");
    setStatus("Freighter needs one more approval. Review and sign the enrollment message; this is not a transaction and cannot move funds.");
    const signed = await withTimeout(signMessage(challenge.message, { networkPassphrase: stellarNetwork.passphrase, address }), 90_000, "The signature request timed out. Open Freighter, cancel any old request, then connect again for a fresh challenge.");
    if (signed.error || !signed.signedMessage) throw new Error("Enrollment message signing was rejected.");
    assertExpectedSigner(address, signed.signerAddress);
    setPhase("issuing");
    setStatus(`Signature approved. VeilPass is issuing the credential and updating the ${stellarNetwork.label} gate.`);
    const issueResponse = await fetch("/api/enrollment/issue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeId: challenge.challengeId, address, message: challenge.message, gateId: challenge.gateId, signature: signedMessageText(signed.signedMessage), commitment }),
    });
    if (!issueResponse.ok) {
      const errorBody = await responseJson<ApiError>(issueResponse);
      throw new Error(enrollmentIssueMessage(errorBody?.error, errorBody?.requestId));
    }
    const issued = issuedCredentialSchema.safeParse(await responseJson<unknown>(issueResponse));
    if (!issued.success) throw new Error("Issuer returned an unexpected response shape. Try again in a moment.");
    setPhase("saving");
    setStatus("Credential issued. Saving it only in this browser.");
    await saveCredential({ ...issued.data, subjectSecret, credentialSalt, walletTag: walletTagFor(address), storedAt: new Date().toISOString() });
    setComplete(true);
    setPhase("complete");
    if (returnTo) {
      setStatus("Credential stored. Returning to private login…");
      window.setTimeout(() => router.replace(returnTo), 500);
    } else {
      setStatus("Credential stored in this browser");
    }
  }

  async function enrollExistingWallet() {
    try {
      setIssue(null);
      await ensureStorageReady();
      const address = await connectWallet();
      setPhase("checking");
      setStatus(`Checking this wallet for at least ${assetRule.minimum} ${assetRule.code} on Stellar ${stellarNetwork.label}.`);
      if (!(await readEligibility(address)).eligible) throw new Error(usesNativeXlm
        ? `This wallet needs at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}. ${stellarNetwork.isMainnet ? "Add XLM to it" : "Fund it with Friendbot"}, then try again.`
        : `This wallet does not yet have ${assetRule.minimum} ${assetRule.code}. ${offersDemoAsset ? "Select “Prepare demo wallet” — no swap or purchase is required." : "Use a wallet that already holds it, then try again."}`);
      await completeEnrollment(address);
    } catch (error) {
      setIssue(error instanceof Error ? error.message : "Enrollment failed.");
      setStatus("Stopped. The message above says what to do.");
    } finally {
      setBusyAction(null);
    }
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
      const challengeResponse = await fetch("/api/demo-asset/challenge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ address }) });
      const challenge = await responseJson<ClaimChallenge & ApiError>(challengeResponse);
      if (!challengeResponse.ok || !challenge) {
        if (challenge?.error === "ASSET_CLAIMED") {
          if (await waitForEligibility(address)) {
            await completeEnrollment(address);
            return;
          }
          throw new Error(`This wallet has already used its one-time ${assetRule.code} ${stellarNetwork.label} setup. If you removed the asset, add the same custom asset again and contact the demo operator.`);
        }
        if (challenge?.error === "ASSET_TRUSTLINE_REQUIRED") throw new Error(`Freighter did not publish the ${assetRule.code} trustline yet. Wait a moment, then try again.`);
        throw new Error("The demo asset service is temporarily unavailable. Try again in a moment.");
      }

      setStatus(`Approve the one-time ${stellarNetwork.label} claim in Freighter`);
      const signed = await signMessage(challenge.message, { networkPassphrase: stellarNetwork.passphrase, address });
      if (signed.error || !signed.signedMessage) throw new Error("Demo asset claim signing was rejected.");
      assertExpectedSigner(address, signed.signerAddress);
      setStatus(`Issuing ${assetRule.minimum} ${assetRule.code} on ${stellarNetwork.label}`);
      const issueResponse = await fetch("/api/demo-asset/issue", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: challenge.challengeId, address, message: challenge.message, signature: signedMessageText(signed.signedMessage) }),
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
      setStatus("Stopped. The message above says what to do.");
    } finally {
      setBusyAction(null);
    }
  }

  const disabled = !disclosed || complete || busyAction !== null;
  const activeStep = phaseStep(phase);
  const enrollLabel = enrollmentButtonLabel({ complete, busy: busyAction === "enroll", phase, usesNativeXlm });

  const ruleText = usesNativeXlm
    ? `A wallet with at least ${assetRule.minimum} XLM on Stellar ${stellarNetwork.label}. No swap, purchase or custom asset.`
    : !offersDemoAsset
      ? `A wallet that already holds at least ${assetRule.minimum} ${assetRule.code} on Stellar ${stellarNetwork.label}. VeilPass does not issue or sell this asset.`
      : `At least ${assetRule.minimum} ${assetRule.code}, a free ${stellarNetwork.label} asset made for this demo. “Prepare demo wallet” sets it up for you.`;
  const started = phase !== "ready";
  const actionButton = "h-12 rounded-[0.625rem] px-5 text-base";

  return (
    <div className="grid gap-4">
      {alreadyEnrolled && !started ? (
        <section aria-labelledby="already-title" className="rounded-2xl border border-signal-400/35 bg-ink-900 p-5 sm:p-6">
          <h2 id="already-title" className="text-lg font-medium">This browser is already enrolled</h2>
          <p className="mt-2 leading-7 text-paper-200">You can skip this page. Come back when the credential is about to expire. Enrolling again with the same wallet keeps your private IDs.</p>
          <NextApps returnTo={returnTo} />
        </section>
      ) : null}

      <section aria-labelledby="enroll-action-title" className="rounded-2xl border border-paper-50/12 bg-ink-900 p-5 sm:p-6">
        <h2 id="enroll-action-title" className="sr-only">Enroll with Freighter</h2>
        <dl className="text-sm leading-6">
          <dt className="text-paper-200">You need</dt>
          <dd className="mt-1 text-base text-paper-50">{ruleText}</dd>
        </dl>
        {!usesNativeXlm ? (
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="min-w-0 break-all font-mono text-xs leading-5 text-paper-200">{assetRule.code}:{assetRule.issuer}</p>
            <Button type="button" variant="outline" onClick={copyAssetDetails} className="min-h-11 shrink-0 rounded-[0.625rem] border-paper-50/18 bg-transparent px-4 hover:bg-paper-50/8">{copied ? <CheckIcon aria-hidden="true" /> : <CopyIcon aria-hidden="true" />}{copied ? "Copied" : "Copy asset"}</Button>
          </div>
        ) : null}

        <hr className="my-6 border-paper-50/12" />
        <label className="flex cursor-pointer items-start gap-3 rounded-lg leading-7 text-paper-200 focus-within:outline-2 focus-within:outline-offset-3 focus-within:outline-ring">
          <Checkbox checked={disclosed} onCheckedChange={(value) => setDisclosed(value === true)} className="mt-1.5" />
          <span>I understand that VeilPass sees my wallet address and balance during enrollment. The apps I log in to do not. This does not hide my IP address or other network activity.</span>
        </label>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
          {offersDemoAsset ? <Button type="button" size="lg" className={`${actionButton} disabled:opacity-60`} disabled={disabled} aria-busy={busyAction === "prepare"} onClick={() => { setBusyAction("prepare"); void prepareDemoWallet(); }}>{complete ? "Enrolled" : busyAction === "prepare" ? `Preparing ${stellarNetwork.label} wallet…` : "Prepare demo wallet"}{busyAction === "prepare" ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}</Button> : null}
          <Button type="button" size="lg" variant={offersDemoAsset ? "outline" : "default"} className={`${actionButton} disabled:opacity-60 ${offersDemoAsset ? "border-paper-50/18 bg-transparent hover:bg-paper-50/8" : ""}`} disabled={disabled} aria-busy={busyAction === "enroll"} aria-describedby={!disclosed ? "enrollment-button-help" : undefined} onClick={() => { setBusyAction("enroll"); void enrollExistingWallet(); }}>{enrollLabel}{busyAction === "enroll" ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}</Button>
          {!disclosed ? <p id="enrollment-button-help" className="text-sm leading-6 text-paper-200">Tick the box first.</p> : null}
        </div>
      </section>

      {overwritePrompt ? <OverwriteConfirmation prompt={overwritePrompt} walletLabel={walletLabel} cancelRef={overwriteCancelRef} onAnswer={answerOverwritePrompt} /> : null}

      {issue ? (
        <Alert variant="destructive" className="rounded-2xl border-alert-400/35 bg-alert-400/[0.08] p-5">
          <AlertTitle>Enrollment could not continue</AlertTitle>
          <AlertDescription className="mt-2 leading-6">{issue}</AlertDescription>
          {isFreighterMissing(issue) ? <a href={FREIGHTER_INSTALL_URL} target="_blank" rel="noreferrer" className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-paper-50 underline underline-offset-4">Install or download Freighter</a> : null}
        </Alert>
      ) : null}

      <section aria-labelledby="enrollment-progress-title" className="rounded-2xl border border-paper-50/12 bg-ink-900 p-5 sm:p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <h2 id="enrollment-progress-title" className="text-lg font-medium">What happens</h2>
          {walletLabel ? <p className="font-mono text-xs text-paper-200">{walletLabel}</p> : null}
        </div>
        <ol className="mt-4 divide-y divide-paper-50/10 border-t border-paper-50/10">
          {enrollmentSteps.map((step, index) => {
            const done = phase === "complete" || index < activeStep;
            const current = index === activeStep && phase !== "complete";
            return (
              <li key={step.label} aria-current={current ? "step" : undefined} className="grid grid-cols-[1.5rem_1fr] gap-x-3 py-3">
                <span className={`grid h-6 place-items-center font-mono text-sm ${done || current ? "text-signal-400" : "text-paper-200"}`}>{done ? <CheckIcon aria-hidden="true" size={16} weight="bold" /> : index + 1}</span>
                <span>
                  <strong className={`font-medium ${current ? "text-signal-400" : "text-paper-50"}`}>{step.label}</strong>
                  <span className="block text-sm leading-6 text-paper-200">{step.detail}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <p role="status" aria-live="polite" className={started ? "mt-3 border-t border-paper-50/10 pt-4 leading-7 text-paper-50" : "sr-only"}>{status}</p>
      </section>

      {complete && !returnTo ? (
        <section aria-labelledby="complete-title" className="rounded-2xl border border-signal-400/35 bg-ink-900 p-5 sm:p-6">
          <h2 id="complete-title" className="text-lg font-medium">You are enrolled</h2>
          <p className="mt-2 leading-7 text-paper-200">Log in to App A next, then App B, and compare the ID each one gives you. Clearing this site&apos;s data removes the credential. You would then need to enroll again, and apps would see new IDs.</p>
          {storagePersisted === false ? <p className="mt-2 leading-7 text-paper-200">Your browser may delete this credential if it runs low on space. If login asks you to enroll again, use the same wallet and your private IDs stay the same.</p> : null}
          <NextApps />
        </section>
      ) : null}
    </div>
  );
}

function OverwriteConfirmation({ prompt, walletLabel, cancelRef, onAnswer }: { prompt: OverwritePrompt; walletLabel: string | null; cancelRef: RefObject<HTMLButtonElement | null>; onAnswer: (answer: OverwriteAnswer) => void }) {
  const different = prompt.choice.kind === "ask-different";
  const button = "min-h-11 rounded-[0.625rem] px-4";
  const outline = `${button} border-paper-50/18 bg-transparent hover:bg-paper-50/8`;
  return (
    <section role="alert" aria-labelledby="overwrite-title" className="rounded-2xl border border-alert-400/35 bg-ink-900 p-5 sm:p-6">
      <h2 id="overwrite-title" className="text-lg font-medium">{different ? "Replace the credential in this browser?" : "Is this the same wallet as before?"}</h2>
      <p className="mt-2 leading-7 text-paper-200">
        {prompt.choice.kind === "ask-different"
          ? `This browser holds a credential for wallet ${prompt.choice.existingTag}. Enrolling ${walletLabel ?? "this wallet"} replaces it, and every app will see a new private ID for you. The old ID stops working here.`
          : "This browser already holds a credential from an earlier enrollment. If it is the same wallet, you keep your private ID in every app. If it is a different wallet, you get a new ID and the old one stops working here."}
      </p>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {different ? (
          <Button type="button" variant="outline" className={outline} onClick={() => onAnswer("new-id")}>Replace it</Button>
        ) : (
          <>
            <Button type="button" variant="outline" className={outline} onClick={() => onAnswer("keep-id")}>Same wallet, keep my ID</Button>
            <Button type="button" variant="outline" className={outline} onClick={() => onAnswer("new-id")}>Different wallet, new ID</Button>
          </>
        )}
        <Button ref={cancelRef} type="button" className={button} onClick={() => onAnswer("cancel")}>Cancel</Button>
      </div>
    </section>
  );
}

function NextApps({ returnTo }: { returnTo?: string }) {
  if (returnTo) return <Button asChild size="lg" className="mt-5 h-12 rounded-[0.625rem] px-5 text-base"><a href={returnTo}>Continue to login</a></Button>;
  return (
    <div className="mt-5 flex flex-col gap-3 sm:flex-row">
      <Button asChild size="lg" className="h-12 rounded-[0.625rem] px-5 text-base"><a href={publicAppLinks.appA}>Continue to App A</a></Button>
      <Button asChild size="lg" variant="outline" className="h-12 rounded-[0.625rem] border-paper-50/18 bg-transparent px-5 text-base text-paper-50 hover:bg-paper-50/8"><a href={publicAppLinks.appB}>Continue to App B</a></Button>
    </div>
  );
}
