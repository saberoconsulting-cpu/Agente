import { countryPages } from './countries';
import { guides } from './guides';
import { sectors } from './sectors';
import { solutions } from './solutions';
import { hubs } from './hubs';
import { pathOf, type LandingGroup, type LandingPage } from './types';

export type { LandingGroup, LandingPage } from './types';
export { pathOf } from './types';
export { hubs, type Hub } from './hubs';

/** Every landing page, in the order they are listed in menus, hubs and the sitemap. */
export const landingPages: LandingPage[] = [...solutions, ...sectors, ...countryPages, ...guides];

export const pagesOf = (group: LandingGroup) => landingPages.filter(page => page.group === group);
export const findPage = (group: LandingGroup, slug: string) => landingPages.find(page => page.group === group && page.slug === slug);
export const pageByPath = (path: string) => landingPages.find(page => pathOf(page) === path);

/** Paths that exist besides the landing pages and hubs, for link checks. */
export const corePaths = ['/', '/planes', '/casos', '/nosotros'] as const;

/** Returns every internal link that points nowhere (used by the integrity check). */
export function brokenLinks(): string[] {
  const known = new Set<string>([...corePaths, ...Object.values(hubs).map(hub => hub.path), ...landingPages.map(pathOf)]);
  return landingPages.flatMap(page => page.related.filter(path => !known.has(path)).map(path => `${pathOf(page)} -> ${path}`));
}
