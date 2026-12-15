// Grid position decides each cell's rules: two columns on phones, four from lg.
const cellRules = [
  "pr-5",
  "border-l pl-5 lg:pl-6",
  "border-t pr-5 lg:border-l lg:border-t-0 lg:pl-6",
  "border-l border-t pl-5 lg:border-t-0 lg:pl-6",
] as const;

const facts = [
  { value: "0", label: "wallet addresses in the host's login result" },
  { value: "1 ID", label: "per app origin, different on every app" },
  { value: "0 tx", label: "to enroll: one off-chain signature" },
  { value: "Noir", label: "proof built in your browser, checked by the host" },
] as const;

/** Hairline frame just outside the content edges (from lg), with a faint dot field behind the host document. */
export function HeroFrame() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 hidden px-2 lg:block">
      <div className="relative mx-auto h-full max-w-[79rem] border-x border-paper-50/[0.06]">
        <div className="absolute inset-y-0 right-0 w-[52%] bg-[radial-gradient(rgb(245_242_233/0.07)_1px,transparent_1px)] [background-size:24px_24px] [mask-image:radial-gradient(ellipse_at_60%_45%,black,transparent_70%)]" />
      </div>
    </div>
  );
}

/** The four plain facts under the hero, each one checkable in the docs. */
export function HeroFacts() {
  return (
    <dl className="mx-auto grid w-full max-w-[76rem] grid-cols-2 border-t border-paper-50/8 lg:grid-cols-4">
      {facts.map((fact, index) => (
        <div
          key={fact.value + fact.label}
          className={`border-paper-50/8 py-6 ${cellRules[index]}`}
        >
          <dt className="font-display text-[1.75rem] leading-none tracking-[-0.02em] text-paper-50 lg:text-[2rem]">{fact.value}</dt>
          <dd className="mt-2.5 max-w-[24ch] text-sm leading-5 text-ink-400">{fact.label}</dd>
        </div>
      ))}
    </dl>
  );
}
