"use client";

import { ArrowRightIcon } from "@phosphor-icons/react/ArrowRight";
import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { loginFailureMessage } from "@/components/demo/login-failure";
import { Button } from "@/components/ui/button";
import { defaultGateId } from "@/lib/gate";
import { NetworkBadge } from "@/components/network-badge";
import { demoGuideUrl, peerNetworkLinks, publicAppLinks } from "@/lib/public-app-links";
import { cn } from "@/lib/utils";
import { VeilPass, VeilPassError } from "@veilpass/sdk";

export type DemoAppId = "app-a" | "app-b";

type View = "checking" | "signed-out" | "signing-in" | "signed-in";

/** The two apps look like two different sites, because that is what they stand in for. */
const apps = {
  "app-a": {
    label: "App A",
    title: "Holder dashboard",
    intro: "You need an eligible wallet to open this page. App A checks that without learning which wallet it is.",
    other: { label: "App B", url: publicAppLinks.appB },
    peer: peerNetworkLinks.appA,
    theme: {
      tone: "dark",
      page: "bg-ink-950 text-paper-50",
      panel: "border-paper-50/12 bg-ink-900",
      line: "border-paper-50/12 divide-paper-50/12",
      muted: "text-paper-200",
      id: "text-signal-400",
      primary: "",
      quiet: "border-paper-50/20 bg-transparent text-paper-50 hover:bg-paper-50/8 hover:text-paper-50",
    },
  },
  "app-b": {
    label: "App B",
    title: "Private feedback",
    intro: "You need an eligible wallet to leave feedback. App B checks that without learning which wallet it is.",
    other: { label: "App A", url: publicAppLinks.appA },
    peer: peerNetworkLinks.appB,
    theme: {
      tone: "light",
      page: "bg-paper-50 text-ink-950",
      panel: "border-ink-950/14 bg-white",
      line: "border-ink-950/14 divide-ink-950/14",
      muted: "text-ink-600",
      id: "text-signal-700",
      primary: "bg-ink-950 text-paper-50 hover:bg-ink-800",
      quiet: "border-ink-950/24 bg-transparent text-ink-950 hover:bg-ink-950/6 hover:text-ink-950",
    },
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

export function HostDemo({ app }: { app: DemoAppId }) {
  const { label, title, intro, other, peer, theme } = apps[app];
  const [view, setView] = useState<View>("checking");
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
    try {
      const result = await new VeilPass({ loginOrigin: publicAppLinks.login }).login({ gateId: defaultGateId });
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
    <div className={cn("flex min-h-[100dvh] flex-col", theme.page)}>
      <header className={cn("border-b", theme.line)}>
        <div className="mx-auto flex min-h-16 max-w-3xl flex-wrap items-center justify-between gap-x-6 px-5 py-2 sm:px-8">
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1">
            <p className="font-semibold">{label} <span className={cn("ml-2 font-normal", theme.muted)}>demo site</span></p>
            <NetworkBadge tone={theme.tone} switchHref={peer} />
          </div>
          <a href={demoGuideUrl} className={cn("inline-flex min-h-11 items-center text-sm underline underline-offset-4", theme.muted)}>Back to the demo guide</a>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-12 sm:px-8 sm:py-20">
        <h1 ref={headingRef} tabIndex={-1} className="text-4xl outline-none font-medium tracking-[-0.02em] sm:text-5xl">{title}</h1>
        <p role="status" aria-live="polite" className={cn("mt-4 max-w-xl text-lg leading-8", theme.muted)}>
          {signedIn
            ? `You are signed in. ${label} checked that you qualify, without seeing your wallet.`
            : view === "signing-in"
              ? "Finish in the VeilPass window. Creating the proof usually takes under a minute, so leave it open."
              : view === "checking" ? "Checking whether you are signed in." : intro}
        </p>

        {problem ? <p role="alert" className={cn("mt-6 rounded-xl border p-4 leading-6", theme.panel)}>{problem}</p> : null}

        {signedIn ? (
          <>
            <section aria-labelledby="known-title" className={cn("mt-10 rounded-2xl border p-5 sm:p-6", theme.panel)}>
              <h2 id="known-title" className="text-lg font-medium">What {label} knows about you</h2>
              <dl className={cn("mt-4 divide-y border-t", theme.line)}>
                <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className={theme.muted}>Your ID here</dt>
                  <dd data-testid="private-id" className={cn("break-all font-mono text-sm leading-6", theme.id)}>{privateId}</dd>
                </div>
                <div className="grid gap-1 py-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className={theme.muted}>Meets the rule</dt>
                  <dd>Yes</dd>
                </div>
                <div className="grid gap-1 pt-4 sm:grid-cols-[10rem_1fr] sm:gap-6">
                  <dt className={theme.muted}>Wallet address</dt>
                  <dd>Not received</dd>
                </div>
              </dl>
            </section>

            {otherId && otherId !== privateId ? (
              <section aria-labelledby="compare-title" className={cn("mt-4 rounded-2xl border p-5 sm:p-6", theme.panel)}>
                <h2 id="compare-title" className="text-lg font-medium">{other.label} knows you as someone else</h2>
                <p data-testid="other-id" className="mt-3 break-all font-mono text-sm leading-6">{otherId}</p>
                <p className={cn("mt-3 max-w-xl leading-7", theme.muted)}>
                  Same browser, same wallet, different ID. Neither site can work out the other ID from its own. This page only knows the other ID because your link carried it here.
                </p>
              </section>
            ) : null}

            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg" className={cn("h-12 rounded-[0.625rem] px-5 text-base", theme.primary)}>
                <a href={`${other.url}/#${otherIdKey}=${encodeURIComponent(privateId)}`}>{otherId ? `Go back to ${other.label}` : `Next: log in to ${other.label}`}<ArrowRightIcon aria-hidden="true" /></a>
              </Button>
              <Button type="button" size="lg" variant="outline" className={cn("h-12 rounded-[0.625rem] px-5 text-base", theme.quiet)} onClick={signOut}>Sign out</Button>
            </div>
            <p className={cn("mt-4 text-sm leading-6", theme.muted)}>Sign out and log in again to check that {label} gives you the same ID every time.</p>
          </>
        ) : (
          <>
            <Button size="lg" className={cn("mt-8 h-12 rounded-[0.625rem] px-5 text-base disabled:opacity-80", theme.primary)} disabled={busy} aria-busy={busy} onClick={signIn}>
              {view === "signing-in" ? "Waiting for VeilPass" : "Login with VeilPass"}
              {busy ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}
            </Button>
            <p className={cn("mt-4 max-w-xl text-sm leading-6", theme.muted)}>A small window opens. If this browser has not enrolled yet, you can do it there with Varial.</p>
          </>
        )}
      </main>
    </div>
  );
}
