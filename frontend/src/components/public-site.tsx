'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, CreditCard, ImageIcon, LifeBuoy, Mail, Users } from 'lucide-react';
import { Brand } from '@/components/brand';
import { Button } from '@/components/ui';
import { LoginScreen } from '@/components/login';
import { BusinessStories } from '@/components/business-stories';
import { useActionConfirmation } from '@/components/action-confirmation';
import { ClosingBand, FloatingAssistant, HomeView, Reveal } from '@/components/public-home';
import type { PublicGo } from '@/components/public-home';
import { planBenefits, planNotes } from '@/content/plans';
import { usePlans } from '@/lib/use-plans';
import legal from '@/content/legal.json';
import { pages } from '@/content/seo';
import { hubs } from '@/content/landing/hubs';

type View = 'inicio' | 'nosotros' | 'planes' | 'casos' | 'acceso';
type Page = Exclude<View, 'acceso'>;
const paths: Record<Page, string> = { inicio: '/', nosotros: '/nosotros', planes: '/planes', casos: '/casos' };
const titles: Record<Page, string> = { inicio: pages.home.title, nosotros: `${pages.nosotros.title} | SABERO AI`, planes: `${pages.planes.title} | SABERO AI`, casos: 'Historias de negocios en Latinoamérica | SABERO AI' };
const tabs: { id: Page; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'nosotros', label: 'Nosotros' },
  { id: 'casos', label: 'Historias' },
  { id: 'planes', label: 'Planes' },
];

function viewFromLocation(): View | null {
  if (typeof window === 'undefined') return null;
  if (window.location.hash === '#acceso' || window.location.hash === '#registro' || new URLSearchParams(window.location.search).get('pago') === 'izipay') return 'acceso';
  const path = window.location.pathname.replace(/\/$/, '');
  if (path === '/planes') return 'planes';
  if (path === '/nosotros') return 'nosotros';
  if (path === '/casos') return 'casos';
  return path === '' ? 'inicio' : null;
}

/** Real link (crawlable, opens in a new tab when asked) that navigates in place on a normal click. */
function NavLink({ target, go, className, current, children }: { target: Page; go: PublicGo; className: string; current?: boolean; children: React.ReactNode }) {
  return (
    <a href={paths[target]} aria-current={current ? 'page' : undefined} className={className}
      onClick={event => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); void go(target); }}>
      {children}
    </a>
  );
}

export function PublicSite({ onReady, initialView = 'inicio' }: { onReady: () => void; initialView?: Page }) {
  const { confirmDiscard } = useActionConfirmation();
  const [view, setView] = useState<View>(initialView);
  const [accessMode, setAccessMode] = useState<'login' | 'register'>('login');
  const [accessPlan, setAccessPlan] = useState('');
  const [paymentReturn, setPaymentReturn] = useState(false);

  useEffect(() => {
    const sync = () => {
      const next = viewFromLocation();
      if (!next) return;
      if (window.location.hash === '#registro') { setAccessMode('register'); setAccessPlan('trial'); }
      setView(next);
      setPaymentReturn(new URLSearchParams(window.location.search).get('pago') === 'izipay');
      if (next !== 'acceso') document.title = titles[next];
    };
    sync();
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
  }, []);

  const go: PublicGo = async (next, mode = 'login', plan = '') => {
    if (view === 'acceso' && next !== 'acceso' && !(await confirmDiscard())) return;
    setAccessMode(mode);
    setAccessPlan(plan);
    setPaymentReturn(false);
    setView(next);
    window.history.pushState(null, '', next === 'acceso' ? `${window.location.pathname}#acceso` : paths[next]);
    if (next !== 'acceso') document.title = titles[next];
    window.scrollTo({ top: 0 });
  };

  if (view === 'acceso') return <LoginScreen key={`${accessMode}-${accessPlan}`} initialMode={accessMode} initialPlan={accessPlan} notice={paymentReturn ? 'Cuando Izipay confirme el pago, prepararemos tu cuenta y te avisaremos por correo cuando puedas entrar. Si quedó pendiente, retómalo desde el registro con el mismo correo y contraseña.' : undefined} onBack={() => void go('inicio')} onReady={onReady} />;

  return (
    <div className="public-fine min-h-screen bg-[#f4f8f7] text-sabero-navy">
      <header className="sticky top-0 z-30 border-b border-sabero-line/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-5">
          <NavLink target="inicio" go={go} className="block" ><Brand size="hero" /></NavLink>
          <nav aria-label="Secciones" className="hidden items-center gap-1 md:flex">
            {tabs.map(tab => (
              <NavLink key={tab.id} target={tab.id} go={go} current={view === tab.id}
                className={`rounded-xl px-4 py-2 text-sm font-bold transition ${view === tab.id ? 'bg-sabero-navy text-white' : 'text-slate-600 hover:bg-sabero-mist hover:text-sabero-electric'}`}>{tab.label}</NavLink>
            ))}
          </nav>
          <Button className="shrink-0 whitespace-nowrap !min-h-10 !px-3 text-xs sm:!min-h-11 sm:!px-4 sm:text-sm" onClick={() => void go('acceso')}>Iniciar sesión</Button>
        </div>
        <nav aria-label="Secciones" className="flex gap-1 overflow-x-auto px-5 pb-3 md:hidden">
          {tabs.map(tab => (
            <NavLink key={tab.id} target={tab.id} go={go} current={view === tab.id}
              className={`shrink-0 rounded-xl px-4 py-2 text-sm font-bold ${view === tab.id ? 'bg-sabero-navy text-white' : 'text-slate-600'}`}>{tab.label}</NavLink>
          ))}
        </nav>
      </header>

      <main>
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-sabero-mist px-5 py-2.5 text-center text-sm text-sabero-navy">
          <span className="font-bold">7 días gratis para tu empresa</span>
          <button type="button" className="inline-flex items-center gap-1.5 font-semibold text-blue-700 hover:underline" onClick={() => void go('acceso', 'register', 'trial')}>Empezar sin tarjeta <ArrowRight aria-hidden="true" className="h-4 w-4" /></button>
        </div>
        {view === 'inicio' && <HomeView go={go} />}
        {view === 'nosotros' && <About go={go} />}
        {view === 'planes' && <Plans go={go} />}
        {view === 'casos' && <BusinessStories go={go} />}
      </main>

      <SiteFooter go={go} />
      <FloatingAssistant go={go} />
    </div>
  );
}

function SiteFooter({ go }: { go: PublicGo }) {
  const linkClass = 'text-sm text-blue-100/80 transition hover:text-sabero-cyan';
  return (
    <footer className="bg-sabero-navy text-white">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 py-14 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
        <div>
          <Brand dark />
          <p className="mt-4 max-w-xs text-sm leading-6 text-blue-100/80">El agente de ventas que atiende tu WhatsApp, entiende las fotos de tus clientes y agenda reuniones por ti.</p>
          <a className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-sabero-cyan hover:underline" href={`mailto:${legal.email}`}><Mail className="h-4 w-4" />{legal.email}</a>
        </div>
        <nav aria-label="Producto">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">Producto</p>
          <ul className="mt-4 grid gap-2.5">
            <li><NavLink target="inicio" go={go} className={linkClass}>Inicio</NavLink></li>
            <li><NavLink target="nosotros" go={go} className={linkClass}>Nosotros</NavLink></li>
            <li><NavLink target="planes" go={go} className={linkClass}>Planes y precios</NavLink></li>
            <li><NavLink target="casos" go={go} className={linkClass}>Historias</NavLink></li>
            <li><button type="button" className={linkClass} onClick={() => void go('acceso')}>Iniciar sesión</button></li>
          </ul>
        </nav>
        <nav aria-label="Explorar">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-blue-200">Explorar</p>
          <ul className="mt-4 grid gap-2.5">
            {Object.values(hubs).map(hub => <li key={hub.path}><Link className={linkClass} href={hub.path}>{hub.menu}</Link></li>)}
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
          <p className="mt-4 text-sm leading-6 text-blue-100/80">Prueba gratis 7 días con las funciones del Básico. Los planes pagos son mensuales y se cobran en dólares.</p>
          <Button className="mt-4" onClick={() => void go('acceso', 'register', 'trial')}>Empezar prueba</Button>
        </div>
      </div>
      <div className="border-t border-white/10 px-5 py-5">
        <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-4 text-xs leading-relaxed text-blue-200/80">
          <p>© {new Date().getFullYear()} {legal.operator}. Todos los derechos reservados.</p>
          <div className="max-w-2xl space-y-1">
            <p className="font-semibold text-blue-100">SABERO AI es partner de Meta para WhatsApp Business.</p>
            <p>WhatsApp y Meta son marcas de Meta Platforms, Inc. Google Calendar y Google Drive son marcas de Google LLC. OpenAI y Claude son marcas de sus respectivos titulares.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">{children}</p>;
}

function About({ go }: { go: PublicGo }) {
  const steps = [
    ['1', 'Conectas tu WhatsApp', 'Vinculas el número de tu negocio de forma oficial, en pocos pasos.'],
    ['2', 'Le enseñas tu negocio', 'Cargas tu catálogo, reglas y documentos. El agente responde con tu información.'],
    ['3', 'Vende y tú supervisas', 'Revisas conversaciones, tomas el control cuando quieras y ves tus oportunidades.'],
  ];
  return (
    <>
      <section className="mx-auto max-w-4xl px-5 py-16 text-center">
        <Reveal>
          <Eyebrow>Nosotros</Eyebrow>
          <h1 className="mt-2 text-4xl font-black tracking-[-0.03em] sm:text-5xl">Tecnología que trabaja con tu equipo, no en su lugar</h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-slate-600">
            En {legal.operator} creamos SABERO AI Sales Engine para que las empresas atiendan mejor a sus clientes por WhatsApp. La inteligencia artificial responde, da seguimiento y agenda; las personas deciden, cierran y cuidan la relación.
          </p>
        </Reveal>
      </section>
      <section className="mx-auto grid max-w-7xl gap-5 px-5 pb-16 md:grid-cols-3">
        {[
          ['Tu información es tuya', 'Cada empresa tiene su propio espacio, y tú eliges qué documentos usa el agente.'],
          ['Humano cuando importa', 'Tu equipo puede tomar cualquier conversación en el momento que quiera.'],
          ['Claro y sin sorpresas', 'Planes mensuales, simples y en dólares, con soporte incluido.'],
        ].map(([title, text], index) => (
          <Reveal key={title} delay={index * 0.1}>
            <article className="h-full rounded-2xl border border-sabero-line bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-enterprise">
              <h3 className="text-lg font-black">{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
            </article>
          </Reveal>
        ))}
      </section>
      <section className="border-y border-sabero-line bg-white px-5 py-16">
        <div className="mx-auto max-w-7xl">
          <Reveal>
            <Eyebrow>Cómo funciona</Eyebrow>
            <h2 className="mt-2 text-3xl font-black tracking-[-0.03em] text-sabero-navy">Empieza en tres pasos</h2>
          </Reveal>
          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {steps.map(([number, title, text], index) => (
              <li key={number}>
                <Reveal delay={index * 0.12}>
                  <div className="h-full rounded-2xl border border-sabero-electric/30 bg-sabero-mist/70 p-6 transition hover:border-sabero-electric hover:bg-white hover:shadow-enterprise">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-sabero-electric text-lg font-black">{number}</span>
                    <h3 className="mt-4 text-lg font-black text-sabero-navy">{title}</h3>
                    <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ol>
        </div>
      </section>
      <div className="pt-16"><ClosingBand go={go} /></div>
    </>
  );
}

function Plans({ go }: { go: PublicGo }) {
  const publicPlans = usePlans();
  return (
    <section className="relative isolate overflow-hidden bg-[#f4f8f7]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[31rem] bg-[radial-gradient(ellipse_at_top,#d8f4ef,transparent_65%),linear-gradient(#edf6fc,transparent)]" />
      <div className="mx-auto max-w-[88rem] px-5 pb-14 pt-12 sm:px-8 sm:pb-20 sm:pt-20">
        <Reveal className="mx-auto max-w-3xl text-center text-sabero-navy">
          <h1 className="text-balance text-4xl font-black tracking-[-0.05em] sm:text-6xl">Gestiona y vende con WhatsApp</h1>
          <p className="mx-auto mt-5 max-w-xl text-pretty text-base leading-7 text-slate-600">Elige el plan según el volumen de imágenes que reciben tus conversaciones y el soporte que necesita tu equipo.</p>
        </Reveal>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:mt-14 xl:grid-cols-5">
          {publicPlans.map((plan, index) => (
            <Reveal key={plan.id} delay={index * 0.08} className="h-full">
              <article className={`relative flex h-full min-w-0 flex-col rounded-[1.75rem] border p-5 transition-shadow hover:shadow-enterprise ${plan.highlight ? 'border-sabero-navy bg-sabero-navy text-white shadow-[0_18px_36px_rgba(10,30,60,0.16)]' : 'border-slate-200 bg-white text-sabero-navy shadow-sm'}`}>
                <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-2 gap-y-1">
                  <h2 className="text-xl font-black tracking-tight">{plan.name}</h2>
                  {plan.highlight && <span className="rounded-full bg-sabero-cyan/15 px-2.5 py-1 text-[11px] font-bold text-sabero-cyan">Recomendado</span>}
                </div>
                <p className={`mt-2 text-sm leading-5 xl:min-h-10 ${plan.highlight ? 'text-blue-100' : 'text-slate-600'}`}>{plan.tagline}</p>
                <p className="mt-5 flex flex-wrap items-baseline gap-x-2"><span className="text-[2.75rem] font-black leading-none tracking-[-0.06em] tabular-nums">${plan.price}</span><span className={`text-xs font-semibold ${plan.highlight ? 'text-blue-100' : 'text-slate-500'}`}>{plan.id === 'trial' ? 'USD / 7 días' : 'USD / mes'}</span></p>
                <ul className={`mb-6 mt-5 grid gap-4 border-t pt-5 text-sm leading-5 ${plan.highlight ? 'border-white/15' : 'border-slate-100'}`}>
                  <li className="flex items-start gap-2.5"><Users aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${plan.highlight ? 'text-sabero-cyan' : 'text-sabero-electric'}`} /><span className="font-semibold">{plan.contacts}</span></li>
                  <li className="flex items-start gap-2.5"><ImageIcon aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${plan.highlight ? 'text-sabero-cyan' : 'text-sabero-electric'}`} /><span className="font-semibold">{plan.images}</span></li>
                  {plan.audios && <li>{plan.audios} audios transcritos {plan.id==='trial'?'durante la prueba':'al mes'}</li>}
                  <li className="flex items-start gap-2.5"><LifeBuoy aria-hidden="true" className={`mt-0.5 h-4 w-4 shrink-0 ${plan.highlight ? 'text-sabero-cyan' : 'text-sabero-electric'}`} /><div><p className="font-semibold">{plan.support.title}</p><p className={`mt-1 text-xs leading-5 ${plan.highlight ? 'text-blue-100' : 'text-slate-600'}`}>{plan.support.detail}</p></div></li>
                </ul>
                <div className="mt-auto">
                  <Button variant={plan.highlight || plan.id === 'trial' ? 'primary' : 'ghost'} className="w-full justify-between" onClick={() => void go('acceso', 'register', plan.id)}>{plan.id === 'trial' ? 'Empezar gratis' : `Elegir ${plan.name}`}<ArrowRight className="ml-2 h-4 w-4 shrink-0" aria-hidden="true" /></Button>
                </div>
              </article>
            </Reveal>
          ))}
        </div>
        <div className="mt-8 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
          <div className="rounded-[1.75rem] border border-slate-200 bg-white p-5 sm:p-6">
            <h2 className="font-black text-sabero-navy">Incluido en todos los planes</h2>
            <ul className="mt-4 grid gap-x-5 gap-y-3 text-sm leading-5 text-slate-700 sm:grid-cols-2">
              {planBenefits.map(item => <li key={item} className="flex items-start gap-2"><Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" />{item}</li>)}
            </ul>
          </div>
          <div className="flex items-start gap-4 rounded-[1.75rem] border border-slate-200 bg-white p-5 sm:p-6">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sabero-mist text-sabero-electric"><CreditCard className="h-5 w-5" aria-hidden="true" /></span>
            <div>
              <h2 className="font-black text-sabero-navy">Paga en USD con Izipay</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">Empieza con 7 días gratis, sin tarjeta. Al terminar la prueba, elige un plan desde tu panel. Izipay acepta tarjetas internacionales y activa tu plan en cuanto confirma el pago.</p>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-8 max-w-3xl text-center text-xs leading-5 text-slate-500">
          {planNotes.map(note => <p key={note}>{note}</p>)}
        </div>
      </div>
    </section>
  );
}
