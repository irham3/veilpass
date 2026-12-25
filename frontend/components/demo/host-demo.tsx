"use client";

import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { motion } from "motion/react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { loginFailureMessage } from "@/components/demo/login-failure";
import { defaultGateId } from "@/lib/gate";
import { NetworkBadge } from "@/components/network-badge";
import { Ticket } from "@/components/ticket/ticket";
import { demoGuideUrl, peerNetworkLinks, publicAppLinks, type AppLinks } from "@/lib/public-app-links";
import { VeilPass, VeilPassError } from "@veilpass/sdk";

export type DemoAppId = "app-a" | "app-b";

type View = "checking" | "signed-out" | "signing-in" | "signed-in";

/** The two apps look like two different sites, because that is what they stand in for. */
const apps = {
  "app-a": {
    key: "a",
    label: "App A",
    title: "Holder dashboard",
    intro: "You need an eligible wallet to open this page. App A checks that without learning which wallet it is.",
    link: "appA",
    other: { label: "App B", link: "appB" },
    peer: peerNetworkLinks.appA,
    tone: "dark",
    button: "btn",
  },
  "app-b": {
    key: "b",
    label: "App B",
    title: "Private feedback",
    intro: "You need an eligible wallet to leave feedback. App B checks that without learning which wallet it is.",
    link: "appB",
    other: { label: "App A", link: "appA" },
    peer: peerNetworkLinks.appB,
    tone: "light",
    button: "btn dark",
  },
} as const;

const otherIdKey = "other-id";

/** The visitor carries this ID in the link between the demo apps. It sits in the URL fragment, which is never sent to a server. */
function readOtherId(): string | null {
  const value = new URLSearchParams(window.location.hash.slice(1)).get(otherIdKey);
  return value && /^[\w-]{8,128}$/.test(value) ? value : null;
}

/** The demo apps are separate origins, so a new fragment always arrives with a new page load. */
const subscribeToNothing = () => () => {};

export function HostDemo({ app, links = publicAppLinks }: { app: DemoAppId; links?: AppLinks }) {
  const { key, label, title, intro, link, other, peer, tone, button } = apps[app];
  const [view, setView] = useState<View>("checking");
  const [verifying, setVerifying] = useState(false);
  const [privateId, setPrivateId] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const busyRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const otherId = useSyncExternalStore(subscribeToNothing, readOtherId, () => null);

  useEffect(() => {
    void fetch("/api/session", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ authenticated: boolean; privateAppId: string }> : null)
      .then((session) => {
        if (session?.authenticated) setPrivateId(session.privateAppId);
        setView(session?.authenticated ? "signed-in" : "signed-out");
      })
      .catch(() => setView("signed-out"));
  }, []);

  /** The button just pressed leaves the page, so keyboard focus needs a new home. */
  function focusHeading() {
    headingRef.current?.focus();
  }

  async function signIn() {
    if (busyRef.current) return;
    busyRef.current = true;
    setProblem(null);
    setView("signing-in");
    setVerifying(false);
    try {
      const result = await new VeilPass({ loginOrigin: links.login }).login({ gateId: defaultGateId, onVerifying: () => setVerifying(true) });
      setPrivateId(result.privateAppId);
      setView("signed-in");
      focusHeading();
    } catch (error) {
      setProblem(loginFailureMessage(error instanceof VeilPassError ? error.code : "SERVICE_UNAVAILABLE"));
      setView("signed-out");
    } finally {
      busyRef.current = false;
    }
  }

  async function signOut() {
    setProblem(null);
    const response = await fetch("/api/session", { method: "DELETE", credentials: "same-origin" }).catch(() => null);
    if (!response?.ok) {
      setProblem("Sign-out did not reach the server. You are still signed in. Try again.");
      return;
    }
    setPrivateId(null);
    setView("signed-out");
    focusHeading();
  }

  const signedIn = view === "signed-in" && privateId;
  const busy = view === "checking" || view === "signing-in";

  return (
    <div className={`host-page on-${tone}`}>
      <header className="host-bar">
        <div>
          <p>{label} <span>demo site</span></p>
          <NetworkBadge tone={tone} switchHref={peer} />
        </div>
        <a href={demoGuideUrl} className="link">Back to the demo guide</a>
      </header>

      <main className="host">
        <div className="host-say">
          <p className="site">{new URL(links[link]).host}</p>
          <h1 ref={headingRef} tabIndex={-1}>{title}</h1>
          <p role="status" aria-live="polite">
            {signedIn
              ? `You are signed in. ${label} checked that you qualify, without seeing your wallet.`
              : view === "signing-in"
                ? verifying ? `${label} is checking your proof. This takes a few seconds.` : "Finish in the VeilPass window. Creating the proof usually takes under a minute, so leave it open."
                : view === "checking" ? "Checking whether you are signed in." : intro}
          </p>

          {problem ? <p role="alert" className="host-note">{problem}</p> : null}

          {signedIn ? (
            <div className="row">
              <a className={button} href={`${links[other.link]}/#${otherIdKey}=${encodeURIComponent(privateId)}`}>{otherId ? `Back to ${other.label}` : `Next: log in to ${other.label}`}</a>
              <button type="button" className="link" onClick={signOut}>Sign out</button>
            </div>
          ) : (
            <>
              <button type="button" className={button} disabled={busy} aria-busy={busy} onClick={signIn}>
                {view === "signing-in" ? verifying ? "Checking the proof" : "Waiting for VeilPass" : "Log in with VeilPass"}
                {busy ? <CircleNotchIcon aria-hidden="true" className="spin" /> : null}
              </button>
              <p className="fine">A small window opens, or a new tab if your browser is full screen. If this browser has not enrolled yet, you can do it there.</p>
            </>
          )}
        </div>

        <div>
          <Ticket app={key} id={privateId ?? undefined} host={new URL(links[link]).host} blank={!signedIn} torn className="alone" />
          <dl className="known">
            <div><dt>Your ID here</dt><dd>{signedIn ? <code data-testid="private-id">{privateId}</code> : "None yet"}</dd></div>
            <div><dt>Meets the rule</dt><dd>{signedIn ? "Yes" : "Not checked"}</dd></div>
            <div><dt>Wallet address</dt><dd>Not received</dd></div>
            {signedIn && otherId && otherId !== privateId ? (
              <motion.div initial={{ y: 12 }} animate={{ y: 0 }}><dt>{other.label} knows you as</dt><dd><code data-testid="other-id">{otherId}</code></dd></motion.div>
            ) : null}
          </dl>
        </div>
      </main>
    </div>
  );
}
