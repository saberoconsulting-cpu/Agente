import type { MetadataRoute } from 'next';
import { hubs, landingPages, pathOf } from '@/content/landing';
import { absolute } from '@/content/seo';

/** Dates are fixed (not "now") so crawlers only see a page as changed when its content really changed. */
const CORE_UPDATED = '2026-12-06';

export default function sitemap(): MetadataRoute.Sitemap {
  const core: MetadataRoute.Sitemap = [
    { url: absolute('/'), lastModified: CORE_UPDATED, changeFrequency: 'weekly', priority: 1 },
    { url: absolute('/planes'), lastModified: CORE_UPDATED, changeFrequency: 'weekly', priority: 0.9 },
    { url: absolute('/casos'), lastModified: CORE_UPDATED, changeFrequency: 'monthly', priority: 0.7 },
    { url: absolute('/nosotros'), lastModified: CORE_UPDATED, changeFrequency: 'monthly', priority: 0.7 },
    { url: absolute('/about'), lastModified: CORE_UPDATED, changeFrequency: 'monthly', priority: 0.4 },
    { url: absolute('/privacy'), lastModified: CORE_UPDATED, changeFrequency: 'yearly', priority: 0.3 },
    { url: absolute('/terms'), lastModified: CORE_UPDATED, changeFrequency: 'yearly', priority: 0.3 },
  ];
  const hubEntries: MetadataRoute.Sitemap = Object.values(hubs).map(hub => ({ url: absolute(hub.path), lastModified: CORE_UPDATED, changeFrequency: 'weekly', priority: 0.8 }));
  const pageEntries: MetadataRoute.Sitemap = landingPages.map(page => ({
    url: absolute(pathOf(page)),
    lastModified: page.updated,
    changeFrequency: 'monthly',
    priority: page.group === 'solucion' ? 0.8 : 0.6,
  }));
  return [...core, ...hubEntries, ...pageEntries];
}
