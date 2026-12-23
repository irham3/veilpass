"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { CopyCommand } from "@/components/ticket/copy";
import { printFontsReady } from "@/components/ticket/print";
import type { Pile, PileState } from "@/components/ticket/pile";
import { APP_NAMES, APP_SAMPLES, SAMPLE_WALLET, type AppKey } from "@/components/ticket/sample";
import { Ticket } from "@/components/ticket/ticket";
import { mainnetDemoPath } from "@/lib/demo/networks";

const KEYS: AppKey[] = ["a", "b", "c"];

export function Hero() {
  const hero = useRef<HTMLElement>(null);
  const slot = useRef<HTMLDivElement>(null);
  const pile = useRef<Pile | null>(null);
  const [{ active, torn }, setState] = useState<PileState>({ active: "a", torn: false });

  useEffect(() => {
    let gone = false;
    // three.js is only fetched here. Without hardware WebGL the flat ticket in the slot stays.
    void Promise.all([import("@/components/ticket/pile"), printFontsReady()])
      .then(async ([{ createPile }]) => {
        if (gone) return;
        const made = await createPile({ hero: hero.current!, slot: slot.current!, tell: setState });
        if (gone) made.dispose();
        else pile.current = made;
      })
      .catch(() => undefined);
    return () => {
      gone = true;
      pile.current?.dispose();
      pile.current = null;
    };
  }, []);

  const choose = (app: AppKey) => pile.current ? pile.current.choose(app) : setState({ active: app, torn: false });
  const rip = () => pile.current ? pile.current.rip() : setState({ active, torn: !torn });

  return (
    <section className="hero on-green" ref={hero} aria-labelledby="hero-title">
      <div className="hero-main">
        <h1 id="hero-title"><span>Prove access</span> <span>Keep the wallet private</span></h1>
        <div className="say">
          <p className="pitch">Your Stellar app learns that a wallet qualifies. It never gets the address.</p>
          <CopyCommand text="npm install @veilpass/sdk" />
          <p className="say-demo"><Link className="link" href="/demo">Try the live demo</Link></p>
          {mainnetDemoPath ? <p className="say-main"><Link className="link" href={mainnetDemoPath}><span><span className="wide">Live on</span> Mainnet beta</span></Link></p> : null}
          <p className="fine">VeilPass itself sees the address at enrollment</p>
        </div>
        <div className="slot" ref={slot}><Ticket key={active} app={active} torn={torn} /></div>
      </div>
      <div className="counter" role="group" aria-label="Try the ticket">
        <div className="pick" role="group" aria-label="App">
          {KEYS.map((key) => <button key={key} type="button" className={`p-${key}`} aria-pressed={key === active} onClick={() => choose(key)}>{APP_NAMES[key]}</button>)}
        </div>
        <p className={torn ? "gets" : "gets whole"} aria-live="polite" data-testid="hero-gets">
          <span className="fresh" key={`${active}${torn}`}>
            {torn
              ? <>{APP_NAMES[active]} gets <strong>{APP_SAMPLES[active].id}</strong> and no address.</>
              : <>With the stub on, {active === "c" ? "your app" : APP_NAMES[active]} would see <strong>{SAMPLE_WALLET}</strong></>}
          </span>
        </p>
        <button type="button" className="btn" onClick={rip}>{torn ? "Put it back" : "Tear off the wallet"}</button>
      </div>
    </section>
  );
}
