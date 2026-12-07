import type { Metadata } from 'next';
import { PublicRoute } from '@/components/public-route';
import { breadcrumbGraph, jsonLd, pageMetadata, pages } from '@/content/seo';

export const metadata: Metadata = pageMetadata(pages.nosotros);

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbGraph([{ name: 'Inicio', path: '/' }, { name: pages.nosotros.title, path: pages.nosotros.path }])) }} />
      <PublicRoute view="nosotros" />
    </>
  );
}
