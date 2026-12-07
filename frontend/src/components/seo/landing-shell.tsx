import Link from 'next/link';
import { ArrowRight, Mail } from 'lucide-react';
import { Brand } from '@/components/brand';
import legal from '@/content/legal.json';
import { hubs } from '@/content/landing';
import { breadcrumbGraph, jsonLd } from '@/content/seo';
import { formatUsd } from '@/lib/server-plans';

const nav = [
  { href: '/', label: 'Inicio' },
  { href: hubs.solucion.path, label: hubs.solucion.menu },
  { href: hubs.sector.path, label: hubs.sector.menu },
  { href: hubs.guia.path, label: hubs.guia.menu },
  { href: '/planes', label: 'Planes' },
];

export const registerHref = '/#registro';

export function CtaLink({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return (
    <Link href={registerHref} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-sabero-navy px-5 py-2.5 text-sm font-bold text-white transition hover:bg-sabero-electric ${className}`}>
      {children}<ArrowRight aria-hidden="true" className="h-4 w-4" />
    </Link>
  );
}

/** Server-rendered frame for the search landing pages: plain links, no client JavaScript. */
export function LandingShell({ children, fromPrice, trail }: { children: React.ReactNode; fromPrice: number | null; trail?: { name: string; path: string }[] }) {
  const linkClass = 'text-sm text-blue-100/80 transition hover:text-sabero-cyan';
  return (
    <div className="public-fine min-h-screen bg-[#f4f8f7] text-sabero-navy">
      {trail && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbGraph(trail)) }} />}
      <header className="sticky top-0 z-30 border-b border-sabero-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <Link href="/" aria-label="SABERO AI, inicio" className="block"><Brand size="hero" /></Link>
          <nav aria-label="Secciones" className="hidden items-center gap-1 md:flex">
            {nav.map(item => <Link key={item.href} href={item.href} className="rounded-xl px-4 py-2 text-sm font-bold text-slate-600 transition hover:bg-sabero-mist hover:text-sabero-electric">{item.label}</Link>)}
          </nav>
          <Link href="/#acceso" className="shrink-0 whitespace-nowrap rounded-xl bg-sabero-navy px-4 py-2.5 text-sm font-bold text-white hover:bg-sabero-electric">Iniciar sesión</Link>
        </div>
        <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto px-5 pb-3 md:hidden">
          {nav.map(item => <Link key={item.href} href={item.href} className="shrink-0 rounded-xl px-4 py-2 text-sm font-bold text-slate-600">{item.label}</Link>)}
        </nav>
      </header>
      <main>{children}</main>
      <footer className="bg-sabero-navy text-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Brand dark />
            <p className="mt-4 max-w-xs text-sm leading-6 text-blue-100/80">El agente de ventas que atiende tu WhatsApp, entiende las fotos de tus clientes y agenda reuniones por ti.</p>
            <a className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-sabero-cyan hover:underline" href={`mailto:${legal.email}`}><Mail className="h-4 w-4" />{legal.email}</a>
          </div>
          <nav aria-label="Explorar">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">Explorar</p>
            <ul className="mt-4 grid gap-2.5">
              {Object.values(hubs).map(hub => <li key={hub.path}><Link className={linkClass} href={hub.path}>{hub.menu}</Link></li>)}
              <li><Link className={linkClass} href="/planes">Planes y precios</Link></li>
              <li><Link className={linkClass} href="/casos">Historias</Link></li>
              <li><Link className={linkClass} href="/nosotros">Nosotros</Link></li>
            </ul>
          </nav>
          <nav aria-label="Legal">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">Legal</p>
            <ul className="mt-4 grid gap-2.5">
              <li><Link className={linkClass} href="/terms">Términos y condiciones</Link></li>
              <li><Link className={linkClass} href="/privacy">Política de privacidad</Link></li>
              <li><Link className={linkClass} href="/about">Sobre la aplicación</Link></li>
            </ul>
          </nav>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">Empieza hoy</p>
            <p className="mt-4 text-sm leading-6 text-blue-100/80">Prueba gratis 7 días con las funciones del Básico.{fromPrice !== null ? ` Los planes pagos empiezan en ${formatUsd(fromPrice)} al mes.` : ''}</p>
            <CtaLink className="mt-4">Empezar prueba</CtaLink>
          </div>
        </div>
        <div className="border-t border-white/10 px-5 py-5">
          <div className="mx-auto max-w-7xl text-xs leading-relaxed text-blue-200/80">
            <p>© {new Date().getFullYear()} {legal.operator}. Todos los derechos reservados.</p>
            <p className="mt-1 max-w-2xl">WhatsApp y Meta son marcas de Meta Platforms, Inc. Google Calendar y Google Drive son marcas de Google LLC. OpenAI y Claude son marcas de sus respectivos titulares.</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

export function Breadcrumbs({ trail }: { trail: { name: string; path: string }[] }) {
  return (
    <nav aria-label="Ruta de navegación" className="text-sm text-slate-500">
      <ol className="flex flex-wrap items-center gap-1.5">
        {trail.map((item, index) => (
          <li key={item.path} className="flex items-center gap-1.5">
            {index > 0 && <span aria-hidden="true">/</span>}
            {index === trail.length - 1 ? <span aria-current="page" className="font-semibold text-sabero-navy">{item.name}</span> : <Link href={item.path} className="hover:text-sabero-electric hover:underline">{item.name}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}
