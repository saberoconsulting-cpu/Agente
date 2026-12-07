import Link from 'next/link';
import { pageByPath, hubs, pathOf, type LandingPage } from '@/content/landing';
import { faqGraph, jsonLd, webPageGraph } from '@/content/seo';
import { Breadcrumbs, CtaLink, LandingShell } from './landing-shell';

const dateFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

function Content({ page }: { page: LandingPage }) {
  return (
    <>
      {page.sections.map(section => (
        <section key={section.h2} className="mt-10">
          <h2 className="text-2xl font-black tracking-tight sm:text-3xl">{section.h2}</h2>
          {section.paragraphs?.map(text => <p key={text} className="mt-4 text-base leading-8 text-slate-700">{text}</p>)}
          {section.bullets && <ul className="mt-4 grid list-disc gap-2 pl-6 text-base leading-7 text-slate-700">{section.bullets.map(item => <li key={item}>{item}</li>)}</ul>}
          {section.steps && <ol className="mt-4 grid list-decimal gap-2 pl-6 text-base leading-7 text-slate-700">{section.steps.map(item => <li key={item}>{item}</li>)}</ol>}
          {section.table && (
            <div className="mt-4 overflow-x-auto rounded-2xl border border-sabero-line bg-white">
              <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
                <caption className="sr-only">{section.table.caption}</caption>
                <thead className="bg-sabero-mist"><tr>{section.table.head.map(cell => <th key={cell} scope="col" className="px-4 py-3 font-bold">{cell}</th>)}</tr></thead>
                <tbody>{section.table.rows.map(row => <tr key={row[0]} className="border-t border-sabero-line">{row.map((cell, index) => index === 0 ? <th key={cell} scope="row" className="px-4 py-3 font-semibold">{cell}</th> : <td key={cell} className="px-4 py-3 text-slate-700">{cell}</td>)}</tr>)}</tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </>
  );
}

/** One search landing page: a single H1, a quotable direct answer, the sections, FAQ, internal links and a call to action. */
export function LandingArticle({ page, fromPrice }: { page: LandingPage; fromPrice: number | null }) {
  const hub = hubs[page.group];
  const path = pathOf(page);
  const trail = [{ name: 'Inicio', path: '/' }, { name: hub.menu, path: hub.path }, { name: page.label, path }];
  const related = page.related.map(pageByPath).filter((item): item is LandingPage => Boolean(item));
  const isGuide = page.group === 'guia';
  return (
    <LandingShell fromPrice={fromPrice} trail={trail}>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(webPageGraph({ title: page.title, description: page.description, path, article: isGuide ? { published: page.published, updated: page.updated } : undefined })) }} />
      {page.faq.length > 0 && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqGraph(page.faq)) }} />}
      <article className="mx-auto max-w-4xl px-5 py-10 sm:py-14">
        <Breadcrumbs trail={trail} />
        <p className="mt-8 text-xs font-black uppercase tracking-[0.2em] text-blue-700">{page.eyebrow}</p>
        <h1 className="mt-3 text-4xl font-black leading-tight tracking-tight sm:text-5xl">{page.h1}</h1>
        <p className="mt-5 text-lg leading-8 text-slate-700">{page.intro}</p>
        <div className="mt-8 rounded-3xl border border-sabero-line bg-white p-6 shadow-sm">
          <h2 className="text-xl font-black">{page.quick.q}</h2>
          <p className="mt-3 text-base leading-8 text-slate-700">{page.quick.a}</p>
        </div>
        <div className="mt-8 flex flex-wrap items-center gap-3">
          <CtaLink>Probar 7 días gratis</CtaLink>
          <Link href="/planes" className="text-sm font-bold text-blue-700 hover:underline">Ver planes</Link>
        </div>
        <Content page={page} />
        {page.faq.length > 0 && (
          <section className="mt-12">
            <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Preguntas frecuentes</h2>
            <dl className="mt-4 grid gap-4">
              {page.faq.map(item => (
                <div key={item.q} className="rounded-2xl border border-sabero-line bg-white p-5">
                  <dt className="font-bold">{item.q}</dt>
                  <dd className="mt-2 text-base leading-7 text-slate-700">{item.a}</dd>
                </div>
              ))}
            </dl>
          </section>
        )}
        {related.length > 0 && (
          <nav aria-label="Páginas relacionadas" className="mt-12">
            <h2 className="text-xl font-black">Te puede interesar</h2>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {related.map(item => <li key={pathOf(item)}><Link href={pathOf(item)} className="block rounded-xl border border-sabero-line bg-white px-4 py-3 text-sm font-bold text-sabero-navy hover:border-sabero-electric hover:text-sabero-electric">{item.label}</Link></li>)}
            </ul>
          </nav>
        )}
        <section className="mt-12 rounded-3xl bg-sabero-navy p-8 text-white">
          <h2 className="text-2xl font-black">Pon a vender tu WhatsApp</h2>
          <p className="mt-3 text-base leading-7 text-blue-100/85">Crea tu cuenta, conecta tu número y deja que el agente atienda mientras tu equipo supervisa.</p>
          <CtaLink className="mt-5 !bg-white !text-sabero-navy hover:!bg-sabero-mist">Empezar prueba gratis</CtaLink>
        </section>
        <p className="mt-8 text-xs text-slate-500">{isGuide ? `Publicado el ${dateFormat.format(new Date(page.published))}. ` : ''}Actualizado el {dateFormat.format(new Date(page.updated))}.</p>
      </article>
    </LandingShell>
  );
}
