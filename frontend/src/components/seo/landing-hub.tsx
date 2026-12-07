import Link from 'next/link';
import { hubs, pagesOf, pathOf, type LandingGroup } from '@/content/landing';
import { jsonLd, webPageGraph } from '@/content/seo';
import { Breadcrumbs, CtaLink, LandingShell } from './landing-shell';

/** List page for one group of landing pages; it links every page of the group so none is orphaned. */
export function LandingHub({ group, fromPrice }: { group: LandingGroup; fromPrice: number | null }) {
  const hub = hubs[group];
  const trail = [{ name: 'Inicio', path: '/' }, { name: hub.menu, path: hub.path }];
  return (
    <LandingShell fromPrice={fromPrice} trail={trail}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPageGraph({ title: hub.title, description: hub.description, path: hub.path })) }} />
      <div className="mx-auto max-w-5xl px-5 py-10 sm:py-14">
        <Breadcrumbs trail={trail} />
        <p className="mt-8 text-xs font-black uppercase tracking-[0.2em] text-blue-700">{hub.eyebrow}</p>
        <h1 className="mt-3 text-4xl font-black leading-tight tracking-tight sm:text-5xl">{hub.h1}</h1>
        <p className="mt-5 max-w-3xl text-lg leading-8 text-slate-700">{hub.intro}</p>
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {pagesOf(group).map(page => (
            <li key={pathOf(page)}>
              <Link href={pathOf(page)} className="block h-full rounded-2xl border border-sabero-line bg-white p-6 transition hover:border-sabero-electric hover:shadow-md">
                <h2 className="text-lg font-black">{page.label}</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">{page.description}</p>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-12"><CtaLink>Probar 7 días gratis</CtaLink></div>
      </div>
    </LandingShell>
  );
}
