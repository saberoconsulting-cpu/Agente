/**
 * Public landing pages that exist to answer one real search intent each.
 * Everything a page says must be something the product really does (see FACTS in ./facts.ts); no invented figures.
 */
export type Faq = { q: string; a: string };

export type Section = {
  h2: string;
  paragraphs?: string[];
  bullets?: string[];
  /** Numbered steps. */
  steps?: string[];
  table?: { caption: string; head: string[]; rows: string[][] };
};

export type LandingGroup = 'solucion' | 'sector' | 'pais' | 'guia';

export type LandingPage = {
  /** Last URL segment. */
  slug: string;
  group: LandingGroup;
  /** Short name used in link lists and breadcrumbs. */
  label: string;
  /** <title> without the brand suffix (the layout template adds it). Keep it under ~60 characters. */
  title: string;
  /** Meta description, 120 to 160 characters. */
  description: string;
  h1: string;
  eyebrow: string;
  intro: string;
  /** One direct question and a self-contained answer: the passage search engines and AI assistants quote. */
  quick: { q: string; a: string };
  sections: Section[];
  faq: Faq[];
  /** Paths of related pages (internal links). */
  related: string[];
  /** Primary term first, then secondary terms and long-tail searches this page is written for. */
  keywords: string[];
  /** ISO dates. */
  published: string;
  updated: string;
};

export const GROUP_BASE: Record<LandingGroup, string> = { solucion: '', sector: '/sectores', pais: '/paises', guia: '/guias' };

export const pathOf = (page: Pick<LandingPage, 'group' | 'slug'>) => `${GROUP_BASE[page.group]}/${page.slug}`;
