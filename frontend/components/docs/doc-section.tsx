import { CodeBlock } from "@/components/docs/code-block";
import { sectionId, type DocSection as Section, type DocTable } from "@/lib/docs/content";

function Table({ label, table }: { label: string; table: DocTable }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="mt-5 overflow-x-auto rounded-lg border border-line-dark focus-visible:outline-2 focus-visible:outline-signal-400">
      <table className="w-full border-collapse text-left text-sm leading-6">
        <thead>
          <tr className="bg-ink-900">{table.head.map((cell) => <th key={cell} scope="col" className="px-4 py-2.5 font-medium text-paper-50">{cell}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row[0]} className="border-t border-line-dark align-top">
              {row.map((cell, index) => index === 0
                ? <th key={index} scope="row" className="px-4 py-2.5 font-medium text-paper-50">{cell}</th>
                : <td key={index} className="min-w-32 px-4 py-2.5 text-paper-200 [overflow-wrap:anywhere]">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DocSection({ section }: { section: Section }) {
  const id = sectionId(section.heading);
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-heading`} className="scroll-mt-14 border-t border-line-dark pt-8 focus:outline-none lg:scroll-mt-2">
      <h2 id={`${id}-heading`} className="text-xl font-semibold tracking-[-0.02em] sm:text-2xl">
        <a href={`#${id}`} className="rounded-sm underline-offset-4 hover:underline">{section.heading}</a>
      </h2>
      <p className="mt-3 max-w-[68ch] leading-7 text-paper-200 [overflow-wrap:anywhere]">{section.body}</p>
      {section.points ? <ul className="mt-4 max-w-[68ch] list-disc space-y-1.5 pl-5 leading-7 text-paper-200 marker:text-signal-600">{section.points.map((point) => <li key={point}>{point}</li>)}</ul> : null}
      {section.table ? <Table label={section.heading} table={section.table} /> : null}
      {section.code ? <CodeBlock code={section.code} language={section.language} /> : null}
      {section.links ? (
        <ul className="mt-4 grid gap-1">
          {section.links.map((link) => (
            <li key={link.href}>
              <a className="inline-flex min-h-11 items-center text-signal-400 underline decoration-signal-400/40 underline-offset-4 transition-colors hover:decoration-signal-400 focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-signal-400" href={link.href} target="_blank" rel="noopener noreferrer">
                {link.label}<span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
