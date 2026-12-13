import type { ReactNode } from 'react';
import { Check, LockKeyhole } from 'lucide-react';
import type { PublicPlan } from '@/content/plans';

const SUPPORT: Record<string, string> = { trial: 'Correo', basic: 'Correo', standard: 'Correo y guía', pro: 'WhatsApp', business: 'Prioritario' };
export type PlanCardState = 'available' | 'current' | 'locked';

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl bg-slate-50 px-1.5 py-2.5 text-center ring-1 ring-slate-100">
      <p className="truncate text-[11px] font-medium leading-4 text-slate-500">{label}</p>
      <p className="mt-0.5 break-words text-base font-black leading-5 tracking-tight text-sabero-navy sm:text-lg">{value}</p>
    </div>
  );
}

/** Pricing card: plan name, big price, capacity tiles and one action. The popular plan carries the accent bar and badge. */
export function PlanCard({ plan, state = 'available', note, children }: { plan: PublicPlan; state?: PlanCardState; note?: string; children?: ReactNode }) {
  const trial = plan.id === 'trial';
  const current = state === 'current';
  const locked = state === 'locked';
  return (
    <article aria-current={current ? 'true' : undefined}
      className={`relative flex h-full min-w-0 flex-col overflow-hidden rounded-3xl border bg-white transition-shadow ${current ? 'border-sabero-electric shadow-[0_14px_34px_rgba(8,127,255,0.16)]' : plan.highlight && !locked ? 'border-sabero-navy shadow-[0_14px_34px_rgba(10,30,60,0.12)]' : 'border-slate-200 shadow-sm'} ${locked ? 'opacity-70' : 'hover:shadow-enterprise'}`}>
      {(plan.highlight || current) && <span aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${current ? 'bg-sabero-electric' : 'bg-gradient-to-r from-sabero-electric to-sabero-cyan'}`} />}
      <header className={`px-4 pb-4 pt-5 text-center sm:px-5 sm:pb-5 sm:pt-6 ${current || plan.highlight ? 'bg-sabero-mist' : ''}`}>
        <div className="flex min-h-6 flex-wrap items-center justify-center gap-2">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">{trial ? 'Para empezar' : 'Plan mensual'}</p>
          {current ? <span className="rounded-full bg-sabero-electric px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Plan actual</span>
            : plan.highlight && <span className="rounded-full bg-sabero-crimson px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Más elegido</span>}
        </div>
        <h3 className="mt-2 break-words text-xl font-black tracking-tight text-sabero-navy sm:text-2xl">{plan.name}</h3>
        <p className="mt-3 text-4xl font-black leading-none tracking-[-0.05em] text-sabero-electric tabular-nums sm:text-[2.5rem]">{trial ? 'Gratis' : <>{plan.price}<span className="ml-1 text-lg tracking-tight sm:text-xl"> USD</span></>}</p>
        <p className="mt-2 text-xs text-slate-500">{trial ? 'solo 7 días · funciones del Básico' : 'por 30 días'}</p>
      </header>
      <div className="flex flex-1 flex-col border-t border-slate-100 px-4 pb-4 pt-4 sm:px-5 sm:pb-5">
        <p className="text-sm font-bold text-sabero-navy">Capacidad incluida</p>
        <div className="mt-3 grid grid-cols-2 gap-1.5 sm:gap-2">
          <Tile label="Contactos" value={String(parseInt(plan.contactsShort, 10))} />
          <Tile label="Imágenes" value={String(parseInt(plan.imagesShort, 10))} />
          {plan.audios && <Tile label="Audios transcritos" value={String(plan.audios)} />}
          <Tile label="Soporte" value={SUPPORT[plan.id] || '—'} />
          <Tile label="Duración" value={trial ? '7 días' : '30 días'} />
        </div>
        <div className="mt-auto pt-4 sm:pt-5">
          {locked && <p className="mb-3 flex items-center justify-center gap-1.5 text-center text-xs font-semibold text-slate-600"><LockKeyhole aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />{note || 'Disponible cuando termine tu plan'}</p>}
          {current && !children && <p className="flex items-center justify-center gap-1.5 text-sm font-bold text-sabero-electric"><Check aria-hidden="true" className="h-4 w-4" />Es tu plan</p>}
          {!locked && children}
        </div>
      </div>
    </article>
  );
}

/** Four paid plans fit in a row on desktop; five (with the trial) wrap into two rows. */
export function PlanGrid({ children, count }: { children: ReactNode; count: number }) {
  // One column on phones, two on tablets; four across only when the page is wide enough for each card to breathe.
  return <div className={`grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-4 ${count > 4 ? '2xl:grid-cols-3' : '2xl:grid-cols-4'}`}>{children}</div>;
}
