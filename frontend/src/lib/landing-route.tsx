import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { LandingArticle } from '@/components/seo/landing-article';
import { LandingHub } from '@/components/seo/landing-hub';
import { findPage, hubs, pagesOf, pathOf, type LandingGroup } from '@/content/landing';
import { pageMetadata } from '@/content/seo';
import { fetchPlans, lowestPaidPrice } from '@/lib/server-plans';

type Params = { params: Promise<{ slug: string }> };

/** Route handlers for one group of landing pages, so each app/<group> folder is a few lines. */
export function landingRoute(group: LandingGroup) {
  return {
    generateStaticParams: () => pagesOf(group).map(page => ({ slug: page.slug })),
    async generateMetadata({ params }: Params): Promise<Metadata> {
      const page = findPage(group, (await params).slug);
      if (!page) return {};
      return pageMetadata({ title: page.title, description: page.description, path: pathOf(page), keywords: page.keywords, type: group === 'guia' ? 'article' : 'website', published: page.published, updated: page.updated });
    },
    async Page({ params }: Params) {
      const page = findPage(group, (await params).slug);
      if (!page) notFound();
      return <LandingArticle page={page} fromPrice={lowestPaidPrice(await fetchPlans())} />;
    },
  };
}

export function hubRoute(group: LandingGroup) {
  const hub = hubs[group];
  return {
    metadata: pageMetadata({ title: hub.title, description: hub.description, path: hub.path }),
    async Page() {
      return <LandingHub group={group} fromPrice={lowestPaidPrice(await fetchPlans())} />;
    },
  };
}
