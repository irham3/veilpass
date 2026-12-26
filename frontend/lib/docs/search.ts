import { docNav, docPath, docs, sectionId } from "./content";
import type { DocSection } from "./types";

export type DocHit = { href: string; page: string; heading: string };

const MAX_HITS = 12;

const searchableText = (section: DocSection) =>
  [section.body, ...(section.points ?? []), ...(section.table?.rows.flat() ?? []), section.code ?? ""].join(" ").toLowerCase();

const index = docNav.flatMap(([slug, page]) => docs[slug].sections.map((section) => ({
  hit: { href: `${docPath(slug)}#${sectionId(section.heading)}`, page, heading: section.heading },
  title: `${page} ${section.heading}`.toLowerCase(),
  text: searchableText(section),
})));

/** Sections that contain every word of the query. Matches in the page name or heading come first. */
export function searchDocs(query: string): DocHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const missingFromTitle = (title: string) => words.filter((word) => !title.includes(word)).length;
  return index
    .filter(({ title, text }) => words.every((word) => title.includes(word) || text.includes(word)))
    .sort((left, right) => missingFromTitle(left.title) - missingFromTitle(right.title))
    .slice(0, MAX_HITS)
    .map(({ hit }) => hit);
}
