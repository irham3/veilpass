export type DocTable = { head: string[]; rows: string[][] };
export type DocSection = { heading: string; body: string; points?: string[]; table?: DocTable; code?: string; language?: string; links?: Array<{ label: string; href: string }>; figure?: "journey" };
export type DocPage = { title: string; intro: string; sections: DocSection[] };
