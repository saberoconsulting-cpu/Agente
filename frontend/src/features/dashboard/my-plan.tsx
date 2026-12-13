'use client';

import { useEffect, useState } from 'react';
import { CalendarClock, Clock3, Mic, AudioLines, Infinity as Unlimited } from 'lucide-react';
import { currentPlans, usePlans } from '@/lib/use-plans';
import { Button } from '@/components/ui';
import { PlanCard, PlanGrid } from '@/components/plan-card';

export type PlanInfo = { plan: string | null; expires_at: string | null };
export type PlanUsage = {
  period: string;
  contacts: { used: number; limit: number | null; not_attended: number };
  images: { used: number; limit: number; own_key: boolean };
  audio?: {enabled:boolean;manual:boolean;limit:number;used:number;ms:number;minutes:number;percent:number;renew:string|null}|null;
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
      {info && !timer && <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-sabero-navy">{info.plan&&planName(info.plan)}<span className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800"><Unlimited size={17}/>Cuenta sin vencimiento</span></div>}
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

function AudioUsage({audio:a}:{audio:NonNullable<PlanUsage['audio']>}) {
  const full = a.percent >= 100;
  const available = a.enabled && !full ? Math.max(0,a.limit-a.used) : 0;
  const raw = Math.max(a.limit ? 100*a.used/a.limit : 0, a.minutes ? 100*a.ms/(60000*a.minutes) : 0);
  const pct = full ? 100 : Math.min(99.9,raw);
  const format = (n:number) => n.toLocaleString('es-PE',{maximumFractionDigits:1});
  const label = pct>0 && pct<0.1 ? '< 0.1' : format(pct);
  const duration = (ms:number) => {
    const s=Math.max(0,Math.floor(ms/1000));
    if(ms>0 && !s)return '< 1 s';
    return s<60 ? s+' s' : Math.floor(s/60)+' min'+(s%60?' '+s%60+' s':'');
  };
  const renew = a.renew && new Date(a.renew).toLocaleDateString('es-PE',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
  const status = !a.enabled?'Inactiva':full?'Agotada':'Activa';
  const tone = !a.enabled?'bg-slate-100 text-slate-600':full?'bg-rose-50 text-rose-800':'bg-emerald-50 text-emerald-800';
  return <article aria-label="Transcripción de audios" className="col-span-full min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
    <div className="bg-gradient-to-br from-teal-50 via-white to-white p-4 sm:p-6">
      <header className="flex flex-wrap items-center gap-2">
        <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-800 text-white"><AudioLines size={21}/></span>
        <h3 className="flex-1 text-base font-bold leading-tight text-sabero-navy sm:text-lg">Transcripción de audios</h3>
        <span className={'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold '+tone}><span className="h-1.5 w-1.5 rounded-full bg-current"/>{status}</span>
      </header>
      {a.enabled && <>
        <div className="mt-5 flex flex-wrap items-baseline gap-x-2 text-sabero-navy">
          <strong className="text-4xl font-black tracking-tight tabular-nums sm:text-5xl">{format(available)}</strong>
          <span className="text-sm font-medium text-slate-600">{available===1?'audio disponible':'audios disponibles'}</span>
        </div>
        <div className="mt-4 flex flex-wrap justify-between gap-1 text-xs font-medium text-slate-600 sm:text-sm">
          <span>{format(a.used)} de {format(a.limit)} audios transcritos</span><strong>{label} % de uso</strong>
        </div>
        <div role="progressbar" aria-label="Cuota de transcripción utilizada" aria-valuenow={pct} className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div style={{width:pct+'%',minWidth:pct?3:0}} className={'h-full rounded-full '+(full?'bg-rose-500':pct>=80?'bg-amber-500':'bg-teal-600')}/>
        </div>
        {pct>=80&&<p role="status" className="mt-3 text-sm font-semibold text-amber-800">{full?'Cuota agotada. El agente sigue respondiendo por texto.':pct>=90?'Queda un 10 % o menos de tu cuota.':'Ya usaste al menos el 80 % de tu cuota.'}</p>}
      </>}
    </div>
    <dl className="grid divide-y divide-slate-200 border-t border-slate-200 bg-slate-50/70 px-4 text-sm sm:grid-cols-3 sm:divide-x sm:divide-y-0 sm:px-0 sm:py-4">
      {[
        {Icon:Clock3,title:'Tiempo transcrito',value:duration(a.ms),hint:a.minutes?duration(a.minutes*60000-a.ms)+' disponibles':'Sin límite de minutos'},
        {Icon:CalendarClock,title:'Renovación de cuota',value:renew||'Cuota única',hint:renew?'Hora UTC':'Periodo de prueba'},
        {Icon:Mic,title:'Envío manual',value:a.manual?'Habilitado':'Desactivado',hint:'Notas de voz'}
      ].map(({Icon,title,value,hint})=><div key={title} className="flex flex-wrap items-center justify-between gap-2 py-3 sm:block sm:px-4 sm:py-0">
        <dt className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><Icon size={16} className="shrink-0 text-teal-700"/>{title}</dt>
        <dd className="text-right font-bold text-sabero-navy sm:mt-2 sm:text-left">{value}<span className="block text-xs font-normal text-slate-500">{hint}</span></dd>
      </div>)}
    </dl>
  </article>;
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
        {usage.audio && <AudioUsage audio={usage.audio} />}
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
