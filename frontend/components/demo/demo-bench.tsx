"use client";

import { motion, useReducedMotion } from "motion/react";
import { Tabs } from "radix-ui";
import { useState } from "react";

import { APP_NAMES, SAMPLE_WALLET, type AppKey } from "@/components/ticket/sample";
import { Ticket } from "@/components/ticket/ticket";
import { createDemoState, runDemoLogin, type DemoApp, type DemoState } from "@/lib/demo/machine";
import type { VerifyResult } from "@/packages/shared/src/contracts";

const apps: ReadonlyArray<{ id: DemoApp; key: AppKey }> = [{ id: "app-a", key: "a" }, { id: "app-b", key: "b" }];

const refusals: Record<string, string> = {
  CREDENTIAL_REVOKED: "Refused. The credential was revoked.",
  CHALLENGE_SPENT: "Refused. That challenge was already used.",
};

type Event = { id: number; label: string; result: VerifyResult };
type View = "none" | "wallet" | "login";

export function DemoBench() {
  const [app, setApp] = useState<DemoApp>("app-a");
  const [state, setState] = useState<DemoState>(createDemoState);
  const [events, setEvents] = useState<Event[]>([]);
  const [view, setView] = useState<View>("none");
  const [count, setCount] = useState(0);
  const reducedMotion = useReducedMotion();
  const key = apps.find((entry) => entry.id === app)!.key;
  const name = APP_NAMES[key];
  const latest = view === "login" ? events[0]?.result : undefined;

  function selectApp(value: string) {
    // Radix only reports values declared by this component's two triggers.
    setApp(value as DemoApp);
    setView("none");
  }

  function login(replay = false) {
    const next = runDemoLogin(state, app, { replay });
    setState(next.state);
    setCount(count + 1);
    setEvents((current) => [{ id: count, label: replay ? "Replayed login" : `Login at ${name}`, result: next.result }, ...current].slice(0, 6));
    setView("login");
  }

  function reset() {
    setState(createDemoState());
    setEvents([]);
    setView("none");
  }

  return (
    <section className="bench on-dark" aria-labelledby="bench-title">
      <div className="bench-head">
        <h2 id="bench-title">No wallet? Try it here</h2>
        <p>A simulation with made-up IDs. No wallet, proof or network is involved.</p>
      </div>
      <div>
        <Tabs.Root value={app} onValueChange={selectApp}>
          <Tabs.List className="pick" aria-label="Demo host application">
            {apps.map((entry) => <Tabs.Trigger key={entry.id} value={entry.id} className={`p-${entry.key}`}>{APP_NAMES[entry.key]}</Tabs.Trigger>)}
          </Tabs.List>
          <Tabs.Content value={app} className="bench-ticket">
            <Ticket key={app} app={key} blank={view === "none" || latest?.ok === false} torn={view !== "wallet"} />
            <p className="gets" aria-live="polite" data-testid="demo-payload">
              {view === "none" ? `${name} has received nothing yet.`
                : view === "wallet" ? <>{name} received the wallet address <strong className="bad">{SAMPLE_WALLET}</strong></>
                : latest?.ok ? <>{name} received <strong>{latest.privateAppId}</strong> and no address.</>
                : <strong className="bad">{refusals[latest?.error ?? ""] ?? latest?.error}</strong>}
            </p>
          </Tabs.Content>
        </Tabs.Root>
        <div className="row">
          <button type="button" className="btn" onClick={() => login()}>Log in with VeilPass</button>
          <button type="button" className="btn ghost" onClick={() => setView("wallet")}>Standard wallet login</button>
        </div>
        <div className="row small">
          <button type="button" className="link" disabled={!state.lastChallengeSpent} onClick={() => login(true)}>Replay last login</button>
          <button type="button" className="link" disabled={state.revoked} onClick={() => setState((current) => ({ ...current, revoked: true }))}>{state.revoked ? "Credential revoked" : "Revoke credential"}</button>
          <button type="button" className="link" onClick={reset}>Start over</button>
        </div>
      </div>
      <div className="receipt log">
        <p>Verification log</p>
        <ol aria-label="Verification log entries" aria-live="polite">
          {events.length ? events.map((event) => (
            <motion.li key={event.id} layout={!reducedMotion} initial={reducedMotion ? false : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}>
              <span>{event.label}</span>
              <b className={event.result.ok ? "" : "bad"}>{event.result.ok ? "Pass" : "Refused"}</b>
              <code>{event.result.ok ? event.result.privateAppId : event.result.error}</code>
            </motion.li>
          )) : <li className="empty">Logins, replays and refusals are listed here.</li>}
        </ol>
      </div>
    </section>
  );
}
