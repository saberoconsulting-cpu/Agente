'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, LockKeyhole } from 'lucide-react';
import { publicPlans } from '@/content/plans';
import { Button } from '@/components/ui';

export type PlanInfo = { plan: string | null; expires_at: string | null };
export type PlanUsage = {
  period: string;
  contacts: { used: number; limit: number | null; not_attended: number };
  images: { used: number; limit: number; own_key: boolean };
};

const DAY = 86400000;
const WARNING_DAYS = 3;

export function planName(plan: string | null) {
  return publicPlans.find(item => item.id === plan)?.name || 'Plan activo';
}

/** Remaining time, refreshed every minute so the counter keeps going down while the page is open. */
export function usePlanTimer(info: PlanInfo | null) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  if (!info?.expires_at) return null;
  const end = Date.parse(info.expires_at);
  const left = end - now;
  const days = Math.max(0, Math.ceil(left / DAY));
  const total = (info.plan === 'trial' ? 7 : 30) * DAY;
  return {
    end, days, expired: left <= 0, warning: left > 0 && left <= WARNING_DAYS * DAY,
    percent: Math.min(100, Math.max(0, (left / total) * 100)),
    text: left <= 0 ? 'Terminó' : left < DAY ? 'Menos de 1 día' : `${days} ${days === 1 ? 'día' : 'días'}`,
    date: new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric' }).format(end),
  };
}

function Bar({ percent, warning }: { percent: number; warning: boolean }) {
  return (
    <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
      <div className={`h-full rounded-full ${warning ? 'bg-amber-500' : 'bg-sabero-electric'}`} style={{ width: `${percent}%` }} />
    </div>
  );
}

/** Compact counter shown on the dashboard home. */
export function PlanCountdown({ info, onOpen }: { info: PlanInfo | null; onOpen: () => void }) {
  const timer = usePlanTimer(info);
  if (!info || !timer) return null;
  return (
    <section aria-label="Plan actual" className={`rounded-3xl border bg-white p-5 ${timer.warning ? 'border-amber-300' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarClock aria-hidden="true" className="h-6 w-6 text-sabero-electric" />
          <div>
            <p className="text-sm text-slate-600">Plan actual</p>
            <p className="text-lg font-black text-sabero-navy">{planName(info.plan)} · {timer.text}{timer.expired ? '' : ' restantes'}</p>
          </div>
        </div>
        <Button variant="ghost" onClick={onOpen}>{timer.warning ? 'Renovar' : 'Ver mi plan'}</Button>
      </div>
      <Bar percent={timer.percent} warning={timer.warning} />
      {timer.warning && <p role="status" className="mt-3 text-sm font-semibold text-amber-700">Tu {info.plan === 'trial' ? 'prueba' : 'plan'} termina el {timer.date}. {info.plan === 'trial' ? 'Elige un plan' : 'Renueva'} para no perder el acceso.</p>}
    </section>
  );
}

/** «Mi plan» section: plan in force, days left and the renew / subscribe action. */
export function MyPlan({ info, usage, loading, owner, onRenew }: { info: PlanInfo | null; usage: PlanUsage | null; loading: boolean; owner: boolean; onRenew: (plan?: string) => void }) {
  const timer = usePlanTimer(info);
  const plan = publicPlans.find(item => item.id === info?.plan);
  const trial = info?.plan === 'trial';
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
      <h1 className="text-3xl font-black text-sabero-navy">Mi plan</h1>
      {loading && !info && <p className="mt-4 text-sm text-slate-600">Consultando tu plan…</p>}
      {info && !timer && <p className="mt-4 text-sm leading-6 text-slate-600">Tu cuenta {info.plan ? <>tiene el plan <strong>{planName(info.plan)}</strong> y </> : ''}no tiene fecha de vencimiento.</p>}
      {usage && <UsageMeters usage={usage} />}
      {info && <PlanList info={info} timer={timer} owner={owner} onRenew={onRenew} />}
      {info && timer && (
        <>
          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Plan actual</dt><dd className="mt-2 text-2xl font-bold text-sabero-navy">{planName(info.plan)}</dd>{plan && !trial && <dd className="text-sm text-slate-600">US${plan.price} al mes</dd>}</div>
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Tiempo restante</dt><dd className={`mt-2 text-2xl font-bold ${timer.warning || timer.expired ? 'text-amber-700' : 'text-sabero-navy'}`}>{timer.text}</dd></div>
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">{timer.expired ? 'Terminó el' : 'Vence el'}</dt><dd className="mt-2 text-2xl font-bold text-sabero-navy">{timer.date}</dd></div>
          </dl>
          <Bar percent={timer.percent} warning={timer.warning} />
          {timer.warning && <p role="status" className="mt-4 text-sm font-semibold text-amber-700">Te quedan pocos días. {trial ? 'Elige un plan' : 'Renueva'} ahora y no perderás el acceso a tu agente.</p>}
          {!trial && <p className="mt-4 text-sm leading-6 text-slate-600">Si renuevas antes de que venza, los días que te queden se suman al nuevo mes.</p>}
          {owner
            ? !trial && <Button className="mt-5" onClick={() => onRenew(info.plan || undefined)}>Renovar mi plan</Button>
            : <p className="mt-5 text-sm text-slate-600">El propietario de tu empresa puede {trial ? 'elegir un plan' : 'renovar'}.</p>}
        </>
      )}
    </div>
  );
}

type Timer = NonNullable<ReturnType<typeof usePlanTimer>>;

/** Every paid plan: free to choose on the trial or after the plan ends; locked while a paid plan is in force. */
function PlanList({ info, timer, owner, onRenew }: { info: PlanInfo; timer: Timer | null; owner: boolean; onRenew: (plan?: string) => void }) {
  const trial = info.plan === 'trial';
  const open = trial || Boolean(timer?.expired);
  const intro = open ? 'Puedes asociarte a cualquier plan.'
    : timer ? `Mientras tu plan esté vigente, los demás se desbloquean cuando termine, el ${timer.date}.`
    : 'Tu cuenta no tiene vencimiento, por eso los planes no se pueden cambiar desde aquí.';
  return (
    <>
      <h2 className="mt-8 text-xl font-black text-sabero-navy">Planes</h2>
      <p className="mt-1 text-sm text-slate-600">{intro}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {publicPlans.filter(item => item.price > 0).map(item => {
          const current = item.id === info.plan;
          const locked = !open && !current;
          return (
            <article key={item.id} aria-current={current ? 'true' : undefined} className={`flex min-w-0 flex-col gap-2 rounded-2xl border p-4 ${current ? 'border-sabero-electric bg-sabero-mist' : locked ? 'border-slate-200 bg-slate-50 opacity-70' : 'border-slate-200 bg-white'}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-sabero-navy">{item.name}</h3>
                <span className="text-sm font-semibold text-sabero-navy">US${item.price} / mes</span>
              </div>
              <p className="text-sm text-slate-600">{item.contacts} · {item.images} · {item.support.title}</p>
              {current && <p className="rounded-full bg-sabero-electric px-3 py-1 text-center text-xs font-bold text-white">Plan actual</p>}
              {locked && <p className="flex items-center gap-1 text-xs font-semibold text-slate-600"><LockKeyhole aria-hidden="true" className="h-3.5 w-3.5" />{timer ? 'Disponible cuando termine tu plan' : 'No disponible en tu cuenta'}</p>}
              {!current && !locked && owner && <Button variant="ghost" onClick={() => onRenew(item.id)}>Contratar {item.name}</Button>}
            </article>
          );
        })}
      </div>
    </>
  );
}

function Meter({ label, used, limit, unit }: { label: string; used: number; limit: number; unit: string }) {
  const percent = Math.min(100, (used / Math.max(1, limit)) * 100);
  const high = used / Math.max(1, limit) >= 0.8;
  return (
    <div className="rounded-2xl border border-slate-200 p-4">
      <div className="flex items-baseline justify-between gap-2"><p className="text-sm text-slate-600">{label}</p><p className={`text-lg font-bold ${high ? 'text-amber-700' : 'text-sabero-navy'}`}>{used} / {limit}</p></div>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={Math.min(used, limit)}><div className={`h-full rounded-full ${high ? 'bg-amber-500' : 'bg-sabero-electric'}`} style={{ width: `${percent}%` }} /></div>
      <p className="mt-2 text-xs text-slate-500">{unit}</p>
    </div>
  );
}

/** Contacts and images used out of the plan allowance, with a warning from 80% and a clear message at the limit. */
function UsageMeters({ usage }: { usage: PlanUsage }) {
  const { contacts, images } = usage;
  const contactsFull = contacts.limit !== null && contacts.used >= contacts.limit;
  const contactsHigh = contacts.limit !== null && contacts.used / contacts.limit >= 0.8;
  const imagesFull = images.limit > 0 && !images.own_key && images.used >= images.limit;
  return (
    <section aria-label="Uso del plan" className="mt-6">
      <h2 className="text-xl font-black text-sabero-navy">Uso de tu plan</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        {contacts.limit !== null && <Meter label="Contactos nuevos" used={contacts.used} limit={contacts.limit} unit={usage.period === 'trial' ? 'Durante tu prueba' : 'Este mes, se reinicia el día 1'} />}
        {images.limit > 0 && <Meter label="Imágenes leídas" used={images.used} limit={images.limit} unit={images.own_key ? 'Usas tu propia clave: no se descuenta' : usage.period === 'trial' ? 'Durante tu prueba' : 'Este mes, se reinicia el día 1'} />}
      </div>
      {contactsFull && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Llegaste al límite de contactos. Los clientes que ya conversan siguen atendidos; los nuevos esperan a una persona{contacts.not_attended ? ` (${contacts.not_attended} esperando)` : ''}. Sube de plan o espera al próximo mes.</p>}
      {!contactsFull && contactsHigh && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Ya usaste más del 80 % de tus contactos del mes.</p>}
      {imagesFull && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Llegaste al límite de imágenes: el agente ya no puede leer fotos nuevas hasta el próximo periodo.</p>}
    </section>
  );
}
