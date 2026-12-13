"use client";

import { CircleNotchIcon } from "@phosphor-icons/react/CircleNotch";
import { EyeSlashIcon } from "@phosphor-icons/react/EyeSlash";
import { SealCheckIcon } from "@phosphor-icons/react/SealCheck";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { defaultGateId } from "@/lib/gate";
import { VeilPass, VeilPassError } from "@veilpass/sdk";
import type { VerifiedLogin } from "@veilpass/shared";

const subscribeToHostOrigin = () => () => {};
const getHostOrigin = () => window.location.origin;
const getServerHostOrigin = () => "Detecting host origin…";

export function HostDemo({ label, purpose, accent }: { label: string; purpose: string; accent: string }) {
  const [status, setStatus] = useState("Checking host session");
  const [login, setLogin] = useState<VerifiedLogin | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const hostOrigin = useSyncExternalStore(subscribeToHostOrigin, getHostOrigin, getServerHostOrigin);
  const loginOrigin = process.env.NEXT_PUBLIC_VEILPASS_LOGIN_ORIGIN ?? "http://login.localhost:3000";

  useEffect(() => {
    let active = true;
    void fetch("/api/session", { credentials: "same-origin", cache: "no-store" })
      .then(async (response) => response.ok ? response.json() as Promise<{ authenticated: boolean; privateAppId: string }> : null)
      .then((session) => {
        if (!active) return;
        if (session?.authenticated) {
          setSessionId(session.privateAppId);
          setStatus("Host session verified");
        } else {
          setStatus((current) => current === "Checking host session" ? "No host session" : current);
        }
      })
      .catch(() => {
        if (active) setStatus((current) => current === "Checking host session" ? "Session status unavailable" : current);
      });
    return () => { active = false; };
  }, []);

  async function signIn() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setLogin(null);
    setStatus("Waiting for the VeilPass popup");
    try {
      const result = await new VeilPass({ loginOrigin }).login({ gateId: defaultGateId });
      setLogin(result);
      setSessionId(result.privateAppId);
      setStatus("Host session verified");
    } catch (error) {
      setStatus(error instanceof VeilPassError ? error.code : "SERVICE_UNAVAILABLE");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return <main className="aperture-field relative grid min-h-[100dvh] place-items-center overflow-hidden p-5 text-paper-50"><div aria-hidden="true" className="aperture-ring absolute -right-24 -top-24 size-96 rounded-full opacity-35" /><section className="relative w-full max-w-2xl rounded-[2.1rem] border border-paper-50/10 bg-paper-50/[0.035] p-1.5 shadow-[0_40px_120px_rgba(0,0,0,0.42)]"><div className="rounded-[1.6rem] bg-ink-900/94 p-6 sm:p-9"><div className="flex items-start justify-between gap-4"><div><p className="eyebrow">{label} · separate host origin</p><h1 className="mt-4 text-4xl font-semibold tracking-[-0.055em]">{purpose}</h1></div><span className="grid size-12 place-items-center rounded-2xl bg-signal-400/10 text-signal-400"><EyeSlashIcon size={24} weight="duotone" /></span></div><p className="mt-4 max-w-xl leading-7 text-paper-200">{accent}</p><dl className="mt-8 grid gap-3 rounded-3xl border border-paper-50/10 bg-ink-950 p-4 text-sm"><div><dt className="text-paper-200">This host origin</dt><dd className="mt-1 break-all font-mono text-paper-50">{hostOrigin}</dd></div><div><dt className="text-paper-200">Login origin</dt><dd className="mt-1 break-all font-mono text-paper-50">{loginOrigin}</dd></div><div><dt className="text-paper-200">Latest activity</dt><dd className="mt-1 flex items-center gap-2 text-paper-50" role="status" aria-live="polite">{sessionId && status === "Host session verified" ? <SealCheckIcon data-testid="session-verified-icon" className="text-signal-400" weight="fill" /> : null}{status}</dd></div></dl><Button size="lg" className="mt-7 w-full rounded-full disabled:opacity-80" disabled={busy} aria-busy={busy} onClick={signIn}><EyeSlashIcon aria-hidden="true" />{busy ? "Waiting for VeilPass" : "Login with VeilPass"}{busy ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}</Button>{status === "CREDENTIAL_REVOKED" && sessionId ? <p className="mt-4 text-xs leading-5 text-paper-200">This new login was rejected. An existing host session may remain active until it expires.</p> : null}{login ? <pre className="mt-5 overflow-x-auto rounded-2xl border border-signal-400/20 bg-signal-400/5 p-4 text-xs leading-6 text-paper-100"><code>{JSON.stringify(login, null, 2)}</code></pre> : <p className="mt-4 text-xs leading-5 text-paper-200">The successful payload contains a scoped private ID and gate result only. It never contains a Stellar wallet address.</p>}</div></section></main>;
}
