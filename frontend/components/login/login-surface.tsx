"use client";

import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";

import { NetworkBadge } from "@/components/network-badge";
import { Button } from "@/components/ui/button";
import { stellarNetwork } from "@/lib/stellar/network";
import { credentialWitnessSchema, type StoredCredential } from "@/packages/credential/src/schema";
import { loadCredential, saveCredential } from "@/packages/credential/src/store";
import { proveMembership } from "@/packages/proof/src/noir";
import { challengeResponseSchema, proofResultSchema, type ChallengeResponse } from "@/packages/shared/src/contracts";

type CredentialWitness = z.infer<typeof credentialWitnessSchema>;

export function witnessFailureMessage(code: string): string {
  if (code === "CREDENTIAL_REVOKED") return "This browser credential is absent from the active gate tree or has been revoked. Re-enroll with Varial to create a new one.";
  if (code === "CREDENTIAL_EXPIRED") return "This browser credential has expired. Renew it with Varial using the same wallet, and apps keep seeing the same private ID.";
  if (code === "GATE_MISMATCH") return "This login link names a gate that this deployment does not serve. Return to the app and try again.";
  if (code === "STALE_EPOCH") return "The gate epoch changed. Re-enroll this browser with Varial before logging in.";
  if (code === "PROOF_INVALID") return "This browser credential failed issuer validation. Re-enroll with Varial.";
  return "The credential witness service is unavailable. Retry after the operator checks the live gate configuration.";
}

export function LoginSurface({ gateId, state, hostOrigin }: { gateId: string; state: string; hostOrigin: string }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState<ChallengeResponse | null>(null);
  const [credential, setCredential] = useState<StoredCredential | null>(null);
  const [credentialLoading, setCredentialLoading] = useState(true);
  const [isProving, setIsProving] = useState(false);
  const [channelIssue, setChannelIssue] = useState<string | null>(null);
  const [credentialNeedsEnrollment, setCredentialNeedsEnrollment] = useState(false);
  const [credentialExpired, setCredentialExpired] = useState(false);
  const [status, setStatus] = useState("Connecting to the app you came from");
  const provingRef = useRef(false);

  useEffect(() => {
    const opener = window.opener;
    if (!opener) {
      const message = "This login window lost its connection to the host app. Close it, then click Login with VeilPass again.";
      const disconnectedTimeout = window.setTimeout(() => {
        setChannelIssue(message);
        setStatus(message);
      }, 0);
      return () => window.clearTimeout(disconnectedTimeout);
    }

    let readyInterval: number | null = null;
    const announceReady = () => opener.postMessage({ type: "veilpass:ready", state }, hostOrigin);
    const receive = (event: MessageEvent) => {
      if (event.origin !== hostOrigin || event.source !== opener || event.data?.type !== "veilpass:challenge" || event.data?.state !== state) return;
      const parsed = challengeResponseSchema.safeParse(event.data.challenge);
      if (!parsed.success || parsed.data.gateId !== gateId || parsed.data.origin !== hostOrigin) {
        setChannelIssue("The host challenge did not match this login request. Close this window and try again.");
        setStatus("Challenge binding rejected");
        return;
      }
      if (readyInterval) window.clearInterval(readyInterval);
      setChallenge(parsed.data);
      setChannelIssue(null);
      setStatus("Ready. Continue when you are.");
    };

    window.addEventListener("message", receive);
    announceReady();
    readyInterval = window.setInterval(announceReady, 750);
    return () => {
      if (readyInterval) window.clearInterval(readyInterval);
      window.removeEventListener("message", receive);
    };
  }, [gateId, hostOrigin, state]);

  useEffect(() => {
    let active = true;
    void loadCredential(gateId)
      .then((value) => {
        if (!active) return;
        setCredential(value);
        // Read the clock here, not in render. An expired credential would only get CREDENTIAL_EXPIRED from the witness service.
        setCredentialExpired(value ? Date.parse(value.expiresAt) <= Date.now() : false);
      })
      .catch(() => {
        if (!active) return;
        setChannelIssue("VeilPass could not read this browser's local credential storage.");
        setStatus("Local credential storage is unavailable");
      })
      .finally(() => {
        if (active) setCredentialLoading(false);
      });
    return () => { active = false; };
  }, [gateId]);

  function enrollThisBrowser() {
    const returnTo = `${window.location.pathname}${window.location.search}`;
    router.push(`/dashboard/enroll?returnTo=${encodeURIComponent(returnTo)}`);
  }

  /** Asks the server for the credential's Merkle path against the gate root as it is now. */
  async function fetchWitness(source: StoredCredential): Promise<CredentialWitness> {
    const response = await fetch("/api/credentials/witness", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        credential: {
          gateId: source.gateId,
          epoch: source.epoch,
          commitment: source.commitment,
          credentialRoot: source.credentialRoot,
          leafNonce: source.leafNonce,
          merklePath: source.merklePath,
          pathIsRight: source.pathIsRight,
          revocationHash: source.revocationHash,
          expiresAt: source.expiresAt,
          issuerPublicKey: source.issuerPublicKey,
          issuerSignature: source.issuerSignature,
        },
      }),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const code = typeof body?.error === "string" ? body.error : "SERVICE_UNAVAILABLE";
      setCredentialNeedsEnrollment(["CREDENTIAL_REVOKED", "CREDENTIAL_EXPIRED", "STALE_EPOCH", "PROOF_INVALID"].includes(code));
      throw new Error(witnessFailureMessage(code));
    }
    setCredentialNeedsEnrollment(false);
    const witness = credentialWitnessSchema.safeParse(body);
    if (!witness.success) throw new Error("The witness service returned an invalid response. Retry later.");
    return witness.data;
  }

  async function prove() {
    if (!challenge || !credential || !window.opener || provingRef.current) return;
    provingRef.current = true;
    setIsProving(true);
    try {
      setStatus("Checking that your credential is still valid");
      const witness = await fetchWitness(credential);
      const freshCredential = { ...credential, ...witness };
      await saveCredential(freshCredential);
      const payload = await proveMembership({ challenge, credential: freshCredential, onStatus: setStatus });
      const parsed = proofResultSchema.safeParse(payload);
      if (!parsed.success) throw new Error("Local proof had an invalid response shape");
      let proofToSend = parsed.data;
      // A failed re-check must not block the proof already made, nor offer re-enrollment, which would give the visitor a new private ID.
      const latest = await fetchWitness(credential).catch(() => {
        setCredentialNeedsEnrollment(false);
        return null;
      });
      if (latest && latest.credentialRoot !== proofToSend.publicInputs.credentialRoot) {
        // Someone enrolled or a credential was revoked while the proof was being made, so the host would reject this root.
        setStatus("The gate changed while your proof was being made. Making it again with the latest data");
        const refreshed = { ...credential, ...latest };
        await saveCredential(refreshed);
        const second = proofResultSchema.safeParse(await proveMembership({ challenge, credential: refreshed, onStatus: setStatus }));
        if (!second.success) throw new Error("Local proof had an invalid response shape");
        proofToSend = second.data;
      }
      window.opener.postMessage({ type: "veilpass:proof", state, payload: proofToSend }, hostOrigin);
      setStatus("Proof sent. This window closes when the app accepts it.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Local proof generation failed");
    } finally {
      provingRef.current = false;
      setIsProving(false);
    }
  }

  const notEnrolled = !credentialLoading && !credential && !channelIssue;
  const waitingForChallenge = Boolean(credential && !challenge && !channelIssue);
  const buttonLoading = credentialLoading || waitingForChallenge || isProving;
  const credentialButtonLabel = isProving
    ? "Creating the proof"
    : waitingForChallenge
      ? "Connecting"
      : channelIssue
        ? "Close this window and try again"
        : "Continue";

  return (
    <main className="mx-auto flex min-h-[100dvh] w-full max-w-md flex-col justify-center px-6 py-10 text-paper-50">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <p className="font-semibold">VeilPass</p>
        <NetworkBadge />
      </div>
      <h1 className="mt-8 text-3xl font-medium tracking-[-0.02em] text-balance">Log in without sharing your wallet</h1>
      <p className="mt-4 leading-7 text-paper-200">
        <span className="break-all font-medium text-paper-50">{new URL(hostOrigin).host}</span> will learn that you qualify on Stellar {stellarNetwork.label} and get an ID made only for that site.
      </p>

      <div className="mt-8 rounded-xl border border-paper-50/12 bg-ink-900 p-4">
        <p className="text-sm leading-6" role={channelIssue ? "alert" : "status"} aria-live="polite">{notEnrolled ? "This browser has not enrolled yet." : credentialExpired ? "This credential expired. Renew it with the same wallet and your private IDs stay the same." : status}</p>
      </div>

      {credentialLoading ? (
        <Button className="mt-4 h-12 w-full rounded-[0.625rem] text-base disabled:opacity-80" size="lg" disabled aria-busy="true">
          Checking this browser
          <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" />
        </Button>
      ) : credential && !credentialExpired ? (
        <Button className="mt-4 h-12 w-full rounded-[0.625rem] text-base disabled:opacity-80" size="lg" disabled={!challenge || isProving || Boolean(channelIssue)} aria-busy={buttonLoading} onClick={prove}>
          {credentialButtonLabel}
          {buttonLoading ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}
        </Button>
      ) : (
        <Button className="mt-4 h-12 w-full rounded-[0.625rem] text-base" size="lg" disabled={Boolean(channelIssue)} onClick={enrollThisBrowser}>{credentialExpired ? "Renew this browser" : "Enroll this browser"}</Button>
      )}

      {credentialNeedsEnrollment ? (
        <Button className="mt-3 h-12 w-full rounded-[0.625rem] text-base" variant="outline" onClick={enrollThisBrowser}>Re-enroll this browser</Button>
      ) : null}

      <p className="mt-4 text-sm leading-6 text-paper-200">
        {credential && !credentialExpired
          ? "This browser creates the proof, which usually takes under a minute. Your secret stays here."
          : "Enroll with Varial: connect, sign a message, then come back to this login. A credential lasts 30 days. Renewing it with the same wallet keeps your private IDs."}
      </p>
    </main>
  );
}
