'use client';

import { useEffect, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { currentPlans, usePlans } from '@/lib/use-plans';
import { Button } from '@/components/ui';
import { PlanCard, PlanGrid } from '@/components/plan-card';

export type PlanInfo = { plan: string | null; expires_at: string | null };
export type PlanUsage = {
  period: string;
  contacts: { used: number; limit: number | null; not_attended: number };
  images: { used: number; limit: number; own_key: boolean };
  catalog_photos?: { used: number; limit: number };
};

const DAY = 86400000;
const WARNING_DAYS = 3;

export function planName(plan: string | null) {
  return currentPlans().find(item => item.id === plan)?.name || 'Plan activo';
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
    <section aria-label="Plan actual" className={`min-w-0 rounded-3xl border bg-white p-4 sm:p-5 ${timer.warning ? 'border-amber-300' : 'border-slate-200'}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarClock aria-hidden="true" className="h-6 w-6 text-sabero-electric" />
          <div>
            <p className="text-sm text-slate-600">Plan actual</p>
            <p className="break-words text-base font-black text-sabero-navy sm:text-lg">{planName(info.plan)} · {timer.text}{timer.expired ? '' : ' restantes'}</p>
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
  const allPlans = usePlans();
  const plan = allPlans.find(item => item.id === info?.plan);
  const trial = info?.plan === 'trial';
  return (
    <div className="min-w-0 rounded-3xl border border-slate-200 bg-white p-4 sm:p-8">
      <h2 className="sr-only">Mi plan</h2>
      {loading && !info && <p className="mt-4 text-sm text-slate-600">Consultando tu plan…</p>}
      {info && !timer && <p className="mt-4 text-sm leading-6 text-slate-600">Tu cuenta {info.plan ? <>tiene el plan <strong>{planName(info.plan)}</strong> y </> : ''}no tiene fecha de vencimiento.</p>}
      {usage && <UsageMeters usage={usage} />}
      {info && <PlanList info={info} timer={timer} owner={owner} onRenew={onRenew} />}
      {info && timer && (
        <>
          <dl className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Plan actual</dt><dd className="mt-1 break-words text-xl font-bold text-sabero-navy sm:mt-2 sm:text-2xl">{planName(info.plan)}</dd>{plan && !trial && <dd className="text-sm text-slate-600">US${plan.price} al mes</dd>}</div>
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">Tiempo restante</dt><dd className={`mt-1 break-words text-xl font-bold sm:mt-2 sm:text-2xl ${timer.warning || timer.expired ? 'text-amber-700' : 'text-sabero-navy'}`}>{timer.text}</dd></div>
            <div className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">{timer.expired ? 'Terminó el' : 'Vence el'}</dt><dd className="mt-1 break-words text-xl font-bold text-sabero-navy sm:mt-2 sm:text-2xl">{timer.date}</dd></div>
          </dl>
          <Bar percent={timer.percent} warning={timer.warning} />
          {timer.warning && <p role="status" className="mt-4 text-sm font-semibold text-amber-700">Te quedan pocos días. {trial ? 'Elige un plan' : 'Renueva'} ahora y no perderás el acceso a tu agente.</p>}
          {!trial && <p className="mt-4 text-sm leading-6 text-slate-600">Cada pago inicia un período de 30 días desde su confirmación.</p>}
          {owner
            ? !trial && <Button className="mt-5" onClick={() => onRenew(info.plan || undefined)}>Renovar mi plan</Button>
            : <p className="mt-5 text-sm text-slate-600">El propietario de tu empresa puede {trial ? 'elegir un plan' : 'renovar'}.</p>}
        </>
      )}
    </div>
  );
}

type Timer = NonNullable<ReturnType<typeof usePlanTimer>>;

/** Every paid plan as a card: free to choose on the trial or after the plan ends; locked while a paid plan is in force. */
function PlanList({ info, timer, owner, onRenew }: { info: PlanInfo; timer: Timer | null; owner: boolean; onRenew: (plan?: string) => void }) {
  const trial = info.plan === 'trial';
  const open = trial || Boolean(timer?.expired);
  const intro = open ? 'Puedes asociarte a cualquier plan.'
    : timer ? `Mientras tu plan esté vigente, los demás se desbloquean cuando termine, el ${timer.date}.`
    : 'Tu cuenta no tiene vencimiento, por eso los planes no se pueden cambiar desde aquí.';
  const allPlans = usePlans();
  const plans = allPlans.filter(item => item.price > 0 || (trial && item.id === 'trial'));
  return (
    <>
      <h2 className="mt-8 text-xl font-black text-sabero-navy">Planes</h2>
      <p className="mt-1 text-sm text-slate-600">{intro}</p>
      <div className="mt-4"><PlanGrid count={plans.length}>
        {plans.map(item => {
          const current = item.id === info.plan;
          const state = current ? 'current' : open ? 'available' : 'locked';
          return (
            <PlanCard key={item.id} plan={item} state={state} note={timer ? undefined : 'No disponible en tu cuenta'}>
              {owner && current && !trial && !timer?.expired && <Button className="w-full" onClick={() => onRenew(item.id)}>Renovar {item.name}</Button>}
              {owner && !current && state === 'available' && <Button className="w-full" onClick={() => onRenew(item.id)}>Contratar {item.name}</Button>}
            </PlanCard>
          );
        })}
      </PlanGrid></div>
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
        {usage.catalog_photos && usage.catalog_photos.used > 0 && <Meter label="Fotos del catálogo" used={usage.catalog_photos.used} limit={usage.catalog_photos.limit} unit="Se liberan al eliminar un producto con foto" />}
        {images.limit > 0 && <Meter label="Imágenes leídas" used={images.used} limit={images.limit} unit={images.own_key ? 'Usas tu propia clave: no se descuenta' : usage.period === 'trial' ? 'Durante tu prueba' : 'Este mes, se reinicia el día 1'} />}
      </div>
      {contactsFull && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Llegaste al límite de contactos. Los clientes que ya conversan siguen atendidos; los nuevos esperan a una persona{contacts.not_attended ? ` (${contacts.not_attended} esperando)` : ''}. Sube de plan o espera al próximo mes.</p>}
      {!contactsFull && contactsHigh && <p role="status" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Ya usaste más del 80 % de tus contactos del mes.</p>}
      {imagesFull && <p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-800">Llegaste al límite de imágenes: el agente ya no puede leer fotos nuevas hasta el próximo periodo.</p>}
    </section>
  );
}
