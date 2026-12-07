import type { MetadataRoute } from 'next';
import { siteUrl } from '@/content/seo';

/** Public pages are open to every crawler, including AI search bots; the API and private integrations are not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/integrations/'] }],
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  };
}
