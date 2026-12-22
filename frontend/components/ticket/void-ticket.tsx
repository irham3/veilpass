import type { ReactNode } from "react";

import { Mark, Paper } from "./paper";

/** The page behind a dead link or a crash: a ticket that admits nobody, and the ways out next to it. */
export function VoidTicket({ word, title, text, children }: { word: string; title: string; text: string; children: ReactNode }) {
  return (
    <main className="void on-dark">
      <div className="host-say">
        <h1>{title}</h1>
        <p>{text}</p>
        <div className="row">{children}</div>
      </div>
      <div className="ticket alone" aria-hidden="true">
        <Paper look="coral" perf="right" className="t-own">
          <span className="t-brand"><Mark />VeilPass</span>
          <span className="t-word">{word}</span>
          <span className="t-host">Not good for entry</span>
          <i data-seal="" />
        </Paper>
      </div>
    </main>
  );
}
