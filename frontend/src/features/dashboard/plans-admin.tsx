'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { Button, Panel } from '@/components/ui';
import type { PlanRow } from '@/lib/use-plans';

type Draft = Omit<PlanRow, 'price' | 'images' | 'contacts' | 'catalog_photos'> & { price: string; images: string; contacts: string; catalog_photos: string };
const toDraft = (row: PlanRow): Draft => ({ ...row, price: String(row.price), images: String(row.images), contacts: String(row.contacts), catalog_photos: String(row.catalog_photos) });
const field = 'mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm';

function PlanEditor({ initial, onSaved }: { initial: PlanRow; onSaved: () => void }) {
  const [draft, setDraft] = useState<Draft>(toDraft(initial));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const trial = initial.id === 'trial';
  const set = (key: keyof Draft) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => { setMessage(null); setDraft(current => ({ ...current, [key]: event.target.value })); };
  const flag = (key: 'highlight' | 'active' | 'audio_enabled' | 'audio_manual') => (event: React.ChangeEvent<HTMLInputElement>) => { setMessage(null); setDraft(current => ({ ...current, [key]: event.target.checked })); };

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true); setMessage(null);
    try {
      await apiRequest(`/platform/admin/plans/${initial.id}`, { method: 'POST', body: JSON.stringify({
        ...draft, price: Number(draft.price.replace(',', '.')), images: Number(draft.images), contacts: Number(draft.contacts), catalog_photos: Number(draft.catalog_photos),
      }) });
      setMessage({ ok: true, text: 'Guardado. Ya se aplica en la web, en los pagos y en los límites.' });
      onSaved();
    } catch (reason) { setMessage({ ok: false, text: reason instanceof Error ? reason.message : 'No se pudo guardar.' }); }
    finally { setSaving(false); }
  }

  return (
    <Panel>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-2 lg:col-span-4">
          <h3 className="text-lg font-bold text-sabero-navy">{initial.name} <span className="ml-1 text-xs font-medium uppercase tracking-wide text-slate-400">{initial.id}</span></h3>
          <div className="flex flex-wrap gap-4 text-sm font-semibold text-slate-700">
            <label className="flex items-center gap-2"><input type="checkbox" checked={draft.highlight} onChange={flag('highlight')} className="h-4 w-4" />Destacado</label>
            {!trial && <label className="flex items-center gap-2"><input type="checkbox" checked={draft.active} onChange={flag('active')} className="h-4 w-4" />Visible y a la venta</label>}
          </div>
        </div>
        <label className="text-sm font-semibold text-slate-700">Nombre<input required maxLength={40} value={draft.name} onChange={set('name')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700">Precio (USD por 30 días)<input required inputMode="decimal" disabled={trial} value={draft.price} onChange={set('price')} className={`${field} disabled:bg-slate-50`} /></label>
        <label className="text-sm font-semibold text-slate-700">Imágenes al mes<input required inputMode="numeric" value={draft.images} onChange={set('images')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700">Contactos al mes<input required inputMode="numeric" value={draft.contacts} onChange={set('contacts')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700">Fotos de catálogo<input required inputMode="numeric" value={draft.catalog_photos} onChange={set('catalog_photos')} className={field} /></label>
        <label>Audios por periodo<input type="number" min={0} max={100000} required className={field} value={draft.audio_count} onChange={set('audio_count')}/></label>
        <label>Minutos por periodo (0 sin tope)<input type="number" min={0} max={1000000} required className={field} value={draft.audio_minutes} onChange={set('audio_minutes')}/></label>
        <label>Segundos por transcripción (0 usa 300)<input type="number" min={0} max={300} required className={field} value={draft.audio_seconds} onChange={set('audio_seconds')}/></label>
        <label><input type="checkbox" checked={draft.audio_enabled} onChange={flag('audio_enabled')}/> Transcripción de audios</label>
        <label><input type="checkbox" checked={draft.audio_manual} onChange={flag('audio_manual')}/> Envío manual de audios</label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2 lg:col-span-3">Frase corta<input maxLength={100} value={draft.tagline} onChange={set('tagline')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-2 lg:col-span-4">Descripción<textarea maxLength={300} rows={2} value={draft.description} onChange={set('description')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-1 lg:col-span-2">Soporte (título)<input maxLength={80} value={draft.support_title} onChange={set('support_title')} className={field} /></label>
        <label className="text-sm font-semibold text-slate-700 sm:col-span-1 lg:col-span-2">Soporte (detalle)<input maxLength={200} value={draft.support_detail} onChange={set('support_detail')} className={field} /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <Button type="submit" disabled={saving}>{saving ? <><Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin" />Guardando…</> : 'Guardar plan'}</Button>
          {message && <p role={message.ok ? 'status' : 'alert'} className={`flex items-center gap-1.5 text-sm font-semibold ${message.ok ? 'text-emerald-700' : 'text-red-700'}`}>{message.ok && <Check aria-hidden="true" className="h-4 w-4" />}{message.text}</p>}
        </div>
      </form>
    </Panel>
  );
}

/** Administrator-only: edit what each plan costs, includes and says. Saved changes apply to the site, payments and limits. */
export function PlansAdmin() {
  const [plans, setPlans] = useState<PlanRow[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { const data = await apiRequest<{ plans: PlanRow[] }>('/platform/admin/plans'); setPlans(data.plans); setError(''); }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudieron cargar los planes.'); setPlans([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return (
    <div className="grid min-w-0 gap-5">
      <div>
        <h2 className="text-xl font-bold text-sabero-navy">Planes</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">Cambia precio, límites y textos de cada plan. Al guardar, se actualizan la página de planes, el registro, el pago con Izipay y los límites de las empresas. Los pagos ya hechos no cambian. Un plan oculto deja de venderse, pero quienes ya lo tienen lo conservan.</p>
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
      <VoiceMetrics/>
      {plans === null && <p className="text-sm text-slate-600">Cargando planes…</p>}
      {plans?.map(plan => <PlanEditor key={`${plan.id}-${plan.updated_at ?? ''}`} initial={plan} onSaved={() => void load()} />)}
    </div>
  );
}

type Metrics = {
  pending:number;
  runtime:null|{active:number;waiting:number;ram_mb:number;cpu_seconds:number;uptime_seconds:number;errors:number};
  rows:{plan:string;company_id:string|null;total:number;minutes:string;avg_ms:string|null;errors:number;cost:number|null}[];
};

function VoiceMetrics(){
  const [metrics,setMetrics]=useState<Metrics>();
  const [error,setError]=useState(false);
  const refresh=useCallback(async()=>{
    try{setMetrics(await apiRequest<Metrics>('/plan-usage/voice-metrics'));setError(false);}
    catch{setError(true);}
  },[]);
  useEffect(()=>{void refresh();},[refresh]);
  const live=metrics?.runtime;
  return <section className="min-w-0 rounded-2xl bg-white p-5 text-sm text-slate-700 shadow-sm">
    <div className="flex justify-between"><h3 className="font-bold">Audio · mes actual (UTC)</h3><button type="button" onClick={refresh}>Actualizar</button></div>
    {error && <p role="alert">No se pudo actualizar el consumo.</p>}
    {metrics && <>
      <p className="my-3">{metrics.pending} pendientes en WhatsApp · {live?`${live.active} solicitudes activas · ${live.waiting} en espera · ${live.ram_mb} MB RAM · ${live.cpu_seconds} s CPU · ${live.errors} errores del servicio desde el inicio`:'Servicio de audio sin conexión'}</p>
      <div className="overflow-x-auto"><table className="w-full text-left"><thead><tr>{['Empresa','Plan','Audios','Minutos','Promedio (ms)','Errores','Costo estimado USD'].map(label=><th className="p-2" key={label}>{label}</th>)}</tr></thead>
      <tbody>{metrics.rows.map(row=><tr key={JSON.stringify([row.plan,row.company_id])} className={row.company_id?'border-t':'bg-slate-100 font-bold'}>
        {[row.company_id??'Total del plan',row.plan,row.total,row.minutes,row.avg_ms??'—',row.errors,row.cost===null?'Sin tarifa':row.cost.toFixed(4)].map((value,i)=><td key={i} className="p-2">{value}</td>)}
      </tr>)}</tbody></table></div>
      {!metrics.rows.length&&<p>Aún no hay actividad de audio este mes.</p>}
      <small>Estimación por tiempo de procesamiento. No se factura a las empresas.</small>
    </>}
  </section>;
}
