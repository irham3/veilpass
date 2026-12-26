import Link from "next/link";

import { CodeBlock } from "@/components/docs/code-block";
import { Journey } from "@/components/ticket/journey";
import { sectionId } from "@/lib/docs/content";
import type { DocSection as Section, DocTable } from "@/lib/docs/types";

function Table({ label, table }: { label: string; table: DocTable }) {
  return (
    <div role="region" aria-label={label} tabIndex={0} className="scroll">
      <table>
        <thead>
          <tr>{table.head.map((cell) => <th key={cell} scope="col">{cell}</th>)}</tr>
        </thead>
        <tbody>
          {table.rows.map((row) => (
            <tr key={row[0]}>
              {row.map((cell, index) => index === 0 ? <th key={index} scope="row">{/^[A-Z]+(_[A-Z]+)+$/.test(cell) ? <code>{cell}</code> : cell}</th> : <td key={index}>{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const PARAGRAPH_LIMIT = 260;

/** Long reference copy, broken between sentences so no block runs past a few lines. */
function paragraphs(body: string): string[] {
  return body.split(/(?<=[.!?]) (?=[A-Z])/).reduce<string[]>((blocks, sentence) => {
    const last = blocks.at(-1);
    if (last && last.length + sentence.length < PARAGRAPH_LIMIT) blocks[blocks.length - 1] = `${last} ${sentence}`;
    else blocks.push(sentence);
    return blocks;
  }, []);
}

export function DocSection({ section }: { section: Section }) {
  const id = sectionId(section.heading);
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`}><a href={`#${id}`}>{section.heading}</a></h2>
      {paragraphs(section.body).map((text) => <p key={text}>{text}</p>)}
      {section.figure === "journey" ? <Journey /> : null}
      {section.points ? <ul className="points">{section.points.map((point) => <li key={point}>{point}</li>)}</ul> : null}
      {section.table ? <Table label={`${section.heading} table`} table={section.table} /> : null}
      {section.code ? <CodeBlock code={section.code} language={section.language} /> : null}
      {section.links ? (
        <ul className="links">
          {section.links.map((link) => (
            <li key={link.href}>
              {link.href.startsWith("/")
                ? <Link className="link" href={link.href}>{link.label}</Link>
                : <a className="link" href={link.href} target="_blank" rel="noopener noreferrer">{link.label}<span className="sr-only"> (opens in a new tab)</span></a>}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
