'use client';

import { DeleteRecordButton, Pagination, usePagination } from '@/components/list-controls';
import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronDown, Pencil, Plus, Trash2, Video } from 'lucide-react';
import { apiBase, apiRequest, authFetch, getToken } from '@/lib/api';
import type { AgentSettings } from '@/lib/types';
import { Button, Panel, StatusPill } from '@/components/ui';
import { useUnsavedChanges } from '@/components/action-confirmation';
import { CatalogToggle } from '@/features/catalog/catalog';

const SABERO_BUSINESS_BRIEF = 'Somos SABERO Consulting. Vendemos software a medida, arquitectura cloud y automatizaciones con IA para empresas que quieren vender mas, operar mejor y escalar.';
const BUSINESS_BRIEF_PREFIX = 'Contexto del negocio: ';
const BUSINESS_BRIEF_SEPARATOR = '\nVende con mensajes cortos:';

function businessBriefFromRules(rules: string | undefined) {
  if (!rules?.startsWith(BUSINESS_BRIEF_PREFIX)) return null;
  const briefStart = BUSINESS_BRIEF_PREFIX.length;
  const briefEnd = rules.lastIndexOf(BUSINESS_BRIEF_SEPARATOR);
  if (briefEnd < briefStart) return null;
  return rules.slice(briefStart, briefEnd).trim() || null;
}

export function AgentConfig({ companyId, settings, reload, pushLog }: { companyId: string; settings: AgentSettings | null; reload: (id?: string) => Promise<void>; pushLog: (m: string) => void }) {
  const [brief, setBrief] = useState(() => businessBriefFromRules(settings?.settings?.system_rules) ?? (companyId === 'sabero' ? SABERO_BUSINESS_BRIEF : ''));
  const [briefTouched, setBriefTouched] = useState(false);
  const [rules, setRules] = useState(settings?.settings?.system_rules || '');
  const [manualServiceName, setManualServiceName] = useState('');
  const [manualServiceDescription, setManualServiceDescription] = useState('');
  const [scheduling, setScheduling] = useState(false);
  const [savingScheduling, setSavingScheduling] = useState(false);
  const [generating, setGenerating] = useState(false);
  useUnsavedChanges('agent-settings', Boolean(
    briefTouched
    || manualServiceName.trim()
    || manualServiceDescription.trim()
    || (settings && scheduling !== Boolean(settings.settings?.scheduling_enabled))
    || (settings && rules !== (settings.settings?.system_rules || ''))
  ));
  useEffect(() => {
    if (briefTouched) return;
    setBrief(businessBriefFromRules(settings?.settings?.system_rules) ?? (companyId === 'sabero' ? SABERO_BUSINESS_BRIEF : ''));
  }, [briefTouched, companyId, settings?.settings?.system_rules]);
  useEffect(() => { setScheduling(Boolean(settings?.settings?.scheduling_enabled)); }, [settings?.settings?.scheduling_enabled]);

  async function saveScheduling() {
    setSavingScheduling(true);
    try {
      await apiRequest('/agent-settings', { method: 'PATCH', body: JSON.stringify({ scheduling_enabled: scheduling }) });
      await reload(companyId);
      pushLog(scheduling ? 'Agenda activada para esta empresa.' : 'Agenda desactivada: el agente atenderá sin proponer citas.');
    } catch { pushLog('No se pudo guardar la agenda. Vuelve a intentarlo.'); }
    finally { setSavingScheduling(false); }
  }

  useEffect(() => {
    setRules(settings?.settings?.system_rules || '');
  }, [settings?.settings?.system_rules]);

  async function generateFromBrief() {
    if (generating) return;
    const cleanBrief = brief.trim();
    if (!cleanBrief) {
      pushLog('Escribe un briefing corto para configurar el agente.');
      return;
    }
    const detected = robustServicesFromBrief(cleanBrief);
    if (!detected.length) {
      pushLog('No se identificaron ofertas comerciales claras. Se conservaron los servicios actuales.');
      return;
    }

    const generatedRules = [
      `Contexto del negocio: ${cleanBrief}`,
      'Vende con mensajes cortos: una idea y una pregunta por turno. Explica solo lo que el cliente necesite.',
      'Para cada servicio, explica la necesidad que resuelve, el cliente ideal, entregables posibles, valor economico y oportunidad comercial.',
      'Distingue claramente entre capacidades anunciadas y experiencia, certificaciones o resultados que todavia deban confirmarse.',
      'No inventes precios, garantias, casos de exito ni condiciones que no esten en la base de conocimiento o politicas comerciales.',
      scheduling ? 'Si ayuda al cliente, ofrece una reunion. Pide los datos de uno en uno.' : 'Ayuda a elegir el producto y avanzar hacia la compra sin proponer reuniones.',
      'Si falta informacion, responde con honestidad y ofrece que el equipo de esta empresa lo confirme.',
    ].join('\n');

    setGenerating(true);
    try {
    await apiRequest('/agent-settings', {
      method: 'PATCH',
      body: JSON.stringify({
        company_id: companyId,
        agent_name: 'Asesor Comercial IA',
        tone: 'consultivo, claro, persuasivo y profesional',
        system_rules: generatedRules,
      }),
    });

    await apiRequest('/agent-settings/services/replace-detected', {
      method: 'POST', body: JSON.stringify({services:detected.map(([name,description])=>({name,description}))}),
    });

    setRules(generatedRules);
    pushLog('Agente comercial configurado desde el briefing.');
    await reload(companyId);
    setBriefTouched(false);
    } finally { setGenerating(false); }
  }

  async function saveRules() {
    await apiRequest('/agent-settings', {
      method: 'PATCH',
      body: JSON.stringify({
        company_id: companyId,
        system_rules: rules,
      }),
    });
    pushLog('Reglas del agente actualizadas.');
    await reload(companyId);
  }

  async function deleteService(id: string, name: string) {
    await apiRequest(`/agent-settings/services/${id}?company_id=${companyId}`, {
      method: 'DELETE',
    });
    pushLog(`Servicio eliminado: ${name}.`);
    await reload(companyId);
  }

  async function addManualService() {
    const name = manualServiceName.trim();
    const description = manualServiceDescription.trim();
    if (!name || !description) {
      pushLog('Completa nombre y descripcion del servicio manual.');
      return;
    }

    await apiRequest('/agent-settings/services', {
      method: 'POST',
      body: JSON.stringify({ company_id: companyId, name, description, active: true }),
    });
    setManualServiceName('');
    setManualServiceDescription('');
    pushLog(`Servicio agregado manualmente: ${name}.`);
    await reload(companyId);
  }
  const pagination=usePagination(settings?.services || []);
  return (
    <div className="grid gap-6">
      <VideoLibrary key={companyId} {...{ companyId, settings, reload, pushLog }} />
      <Panel><h2 className="text-xl font-bold text-sabero-navy">¿Tu negocio necesita citas?</h2><p className="mt-2 text-sm text-slate-500">Opcional. Para vender productos puedes atender sin Calendar. Al activar la agenda, conecta Google antes de ofrecer horarios.</p><label className="my-5 flex items-center gap-3 text-sm font-semibold"><input type="checkbox" checked={scheduling} onChange={event => setScheduling(event.target.checked)} className="h-5 w-5" />Permitir reuniones y citas</label><Button onClick={() => void saveScheduling()} disabled={!settings || savingScheduling}>{savingScheduling ? 'Guardando…' : 'Guardar agenda'}</Button></Panel>
      <CatalogToggle settings={settings} companyId={companyId} reload={reload} pushLog={pushLog} />
      <Panel>
        <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">Configurar con IA</p>
        <h2 className="mt-2 text-3xl font-black text-sabero-navy">Describe tu negocio y preparamos el vendedor</h2>
        <textarea
          className="mt-5 min-h-32 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-sabero-navy outline-none focus:border-sabero-electric"
          value={brief}
          onChange={(event) => { setBrief(event.target.value); setBriefTouched(true); }}
          placeholder="Ejemplo: vendemos software a medida para inmobiliarias, automatizamos ventas por WhatsApp y agendamos demos..."
        />
        <div className="mt-4 flex flex-wrap gap-3">
          <Button disabled={generating} onClick={generateFromBrief}><Bot className="mr-2 h-4 w-4" />{generating?'Generando…':'Generar configuración'}</Button>
          <StatusPill active={Boolean(settings?.settings?.system_rules)} label={settings?.settings?.system_rules ? 'Config editable' : 'Pendiente'} />
        </div>
      </Panel>
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">Instrucciones comerciales</p>
            <h3 className="mt-2 text-2xl font-black text-sabero-navy">{settings?.settings?.agent_name || 'Agente comercial IA'}</h3>
          </div>
          <Button variant="ghost" onClick={saveRules}>Guardar cambios</Button>
        </div>
        <textarea
          className="mt-5 min-h-56 w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold leading-6 text-sabero-navy outline-none focus:border-sabero-electric"
          value={rules}
          onChange={(event) => setRules(event.target.value)}
          placeholder="Aqui quedaran las reglas comerciales del agente. Puedes editarlas manualmente."
        />
      </Panel>
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">Servicios detectados</p>
            <h3 className="mt-2 text-xl font-black text-sabero-navy">Lo que el agente puede vender</h3>
          </div>
          <StatusPill active={Boolean(settings?.services.length)} label={`${settings?.services.length || 0} servicios`} />
        </div>
        <div className="mt-5 grid gap-3 lg:grid-cols-[0.7fr_1.3fr_auto]">
          <input
            className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:border-sabero-electric"
            placeholder="Agregar servicio manual"
            value={manualServiceName}
            onChange={(event) => setManualServiceName(event.target.value)}
          />
          <input
            className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 outline-none focus:border-sabero-electric"
            placeholder="Descripcion comercial del servicio"
            value={manualServiceDescription}
            onChange={(event) => setManualServiceDescription(event.target.value)}
          />
          <Button onClick={addManualService}><Plus className="mr-2 h-4 w-4" />Agregar</Button>
        </div>
        <div className="mt-5 grid gap-3">
          {settings?.services.length ? pagination.items.map((service) => (
            <div key={service.id} className="rounded-2xl border border-slate-200 p-4">
              <div className="flex items-center justify-between gap-4">
                <p className="font-black text-sabero-navy">{service.name}</p>
                <DeleteRecordButton resource="services" id={service.id} name={service.name} reload={()=>reload(companyId)}/>
              </div>
              <p className="mt-2 text-sm text-slate-600">{service.description}</p>
            </div>
          )) : (
            <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-sm font-bold text-slate-500">
              Describe tu negocio y pulsa “Generar configuración”. Los servicios detectados aparecerán aquí.
            </div>
          )}
        </div>
        <Pagination {...pagination} label="servicios"/>
      </Panel>
    </div>
  );
}

function robustServicesFromBrief(brief: string): string[][] {
  const result: string[][] = [];
  const add = (name: string, description: string) => {
    if (!result.some(item => item[0].toLowerCase() === name.toLowerCase())) result.push([name, description]);
  };
  const clean = brief.replace(/\s+/g, ' ').trim();
  if (/\b(vender?|venta|ofrecemos?)\s+(?:de\s+)?terrenos?\b|\blotes?\s+(?:de\s+terreno|vendidos?)\b|venta de lotes/i.test(clean)) {
    add('Venta de terrenos', 'Orientar al comprador sobre los terrenos y lotes disponibles. Confirmar ubicación, características, precio y condiciones del proyecto antes de ofrecerlos.');
  }
  if (/\b(captar|reclutar|incorporar|captaci[oó]n de)\s+asesores?\s+inmobiliarios?\b|asesores? inmobiliarios? independientes?\b/i.test(clean)) {
    const commission = clean.match(/S\/\s*[\d,.]+\s+a\s+S\/\s*[\d,.]+\s+por\s+lote/i)?.[0];
    add('Captación de asesores inmobiliarios', 'Presentar la oportunidad para asesores independientes, capacitación, soporte comercial y digital y flexibilidad de horarios.' + (commission ? ' Comisiones anunciadas de ' + commission + ', sujetas a las condiciones de cada proyecto.' : ' Confirmar las comisiones y condiciones de cada proyecto.'));
  }
  if (!result.length) {
    const offer = clean.match(/\b(?:vendemos|ofrecemos|comercializamos)\s+([^.;]+)/i)?.[1] || '';
    for (const part of offer.split(/,|\s+y\s+/i)) {
      const name = part.trim().replace(/^(?:servicios?\s+de|productos?\s+de)\s+/i, '');
      if (name.length >= 5 && name.length <= 70 && !/S\/|\d{3,}|\b(que|cuando|para|según|mediante|comisiones|desear|captar)\b/i.test(name))
        add(name.charAt(0).toUpperCase() + name.slice(1), 'Asesorar sobre ' + name + ' según las condiciones y características descritas por la empresa.');
    }
  }
  return result;
}



type AgentVideo = { id: string; title: string; description: string; url?: string; preview_url?: string; uploaded: boolean; when: string };
type AgentVideosResponse = { videos: AgentVideo[]; limit: number; active: boolean; cleanup_pending?: boolean };
const videoSignature = (items: AgentVideo[]) => JSON.stringify(items.map(({ id, title, description, when }) => ({ id, title, description, when })));
const MAX_VIDEO_BYTES = 16 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 90;

function videoDurationLabel(seconds: number) {
  const duration = Math.floor(seconds);
  return `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}`;
}

function VideoLibrary({ companyId, reload, pushLog }: Parameters<typeof AgentConfig>[0]) {
  const [videos, setVideos] = useState<AgentVideo[]>([]);
  const [savedSignature, setSavedSignature] = useState('[]');
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [uploadFormOpen, setUploadFormOpen] = useState(false);
  const [editingVideoId, setEditingVideoId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<Pick<AgentVideo, 'title' | 'description' | 'when'> | null>(null);
  const [checkingFile, setCheckingFile] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [when, setWhen] = useState('');
  const uploadInput = useRef<HTMLInputElement>(null);
  const pendingVideos = editingVideoId && editingDraft
    ? videos.map(video => video.id === editingVideoId ? { ...video, ...editingDraft } : video)
    : videos;
  const dirty = videoSignature(pendingVideos) !== savedSignature || Boolean(file || title || description || when);
  useUnsavedChanges('agent-videos', dirty);

  useEffect(() => {
    if (!expanded || loaded) return;
    let active = true;
    setLoading(true);
    apiRequest<AgentVideosResponse>('/agent-settings/videos')
      .then(result => {
        if (active) {
          setVideos(result.videos);
          setSavedSignature(videoSignature(result.videos));
          setUploadFormOpen(result.videos.length === 0);
          setLoaded(true);
          setError('');
        }
      })
      .catch(err => { if (active) setError(err instanceof Error ? err.message : 'No se pudo cargar la biblioteca.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [companyId, expanded, loaded]);

  async function save(nextVideos: AgentVideo[] = pendingVideos) {
    setError('');
    setSaving(true);
    try {
      const result = await apiRequest<AgentVideosResponse>('/agent-settings/videos', {
        method: 'PATCH',
        body: JSON.stringify({ videos: nextVideos.map(({ id, title: itemTitle, description: itemDescription, when: itemWhen }) => ({ id, title: itemTitle, description: itemDescription, when: itemWhen })) }),
      });
      setVideos(result.videos);
      setSavedSignature(videoSignature(result.videos));
      setEditingVideoId(null);
      setEditingDraft(null);
      setLoaded(true);
      await reload(companyId);
      pushLog('Biblioteca de videos guardada.');
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron guardar los videos.'); }
    finally { setSaving(false); }
  }

  async function upload() {
    if (!file) { setError('Selecciona un archivo MP4.'); return; }
    setError('');
    setSaving(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('title', title);
      form.append('description', description);
      form.append('when', when);
      const response = await authFetch(`${apiBase()}/agent-settings/videos`, {
        method: 'POST',
        headers: { 'X-CSRF-Token': getToken() || '' },
        body: form,
      }, '/agent-settings/videos');
      const result = await response.json();
      if (!response.ok) throw new Error(result?.message || 'No se pudo subir el video.');
      setVideos(result.videos);
      setSavedSignature(videoSignature(result.videos));
      setLoaded(true);
      setFile(null); setDuration(null); setTitle(''); setDescription(''); setWhen('');
      setUploadFormOpen(false);
      if (uploadInput.current) uploadInput.current.value = '';
      await reload(companyId);
      pushLog('Video agregado a la biblioteca.');
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo subir el video.'); }
    finally { setSaving(false); }
  }

  async function remove(video: AgentVideo) {
    setError('');
    setSaving(true);
    try {
      const result = await apiRequest<AgentVideosResponse>(`/agent-settings/videos/${encodeURIComponent(video.id)}`, { method: 'DELETE' });
      setVideos(result.videos);
      setSavedSignature(videoSignature(result.videos));
      setLoaded(true);
      setEditingVideoId(null);
      setEditingDraft(null);
      if (result.videos.length === 0) setUploadFormOpen(true);
      await reload(companyId);
      pushLog(result.cleanup_pending ? 'Video quitado; el archivo quedó pendiente de limpieza.' : 'Video quitado de la biblioteca.');
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo quitar el video.'); }
    finally { setSaving(false); }
  }

  async function selectFile(selectedFile: File | null) {
    setError('');
    setFile(null);
    setDuration(null);
    if (!selectedFile) return;
    if (selectedFile.type !== 'video/mp4') {
      setError('Selecciona un archivo de video MP4.');
      if (uploadInput.current) uploadInput.current.value = '';
      return;
    }
    if (!selectedFile.size || selectedFile.size > MAX_VIDEO_BYTES) {
      setError('El video debe pesar como máximo 16 MB.');
      if (uploadInput.current) uploadInput.current.value = '';
      return;
    }

    setCheckingFile(true);
    const source = URL.createObjectURL(selectedFile);
    const probe = document.createElement('video');
    try {
      const seconds = await new Promise<number>((resolve, reject) => {
        probe.preload = 'metadata';
        probe.onloadedmetadata = () => resolve(probe.duration);
        probe.onerror = () => reject(new Error('No pudimos leer la duración del MP4.'));
        probe.src = source;
      });
      if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('No pudimos leer la duración del MP4.');
      if (seconds > MAX_VIDEO_SECONDS) throw new Error('Cada video puede durar como máximo 1 minuto y 30 segundos.');
      setFile(selectedFile);
      setDuration(seconds);
      if (!title) setTitle(selectedFile.name.replace(/\.mp4$/i, '').slice(0, 80));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo validar el video.');
      if (uploadInput.current) uploadInput.current.value = '';
    } finally {
      probe.removeAttribute('src');
      URL.revokeObjectURL(source);
      setCheckingFile(false);
    }
  }

  return <Panel>
    <button type="button" aria-expanded={expanded} aria-controls={`agent-video-library-${companyId}`}
      onClick={() => setExpanded(value => !value)}
      className="flex w-full items-center justify-between gap-4 text-left">
      <span className="flex min-w-0 items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700"><Video size={22}/></span>
        <span className="min-w-0">
          <span className="block text-lg font-black text-sabero-navy">Biblioteca de videos de WhatsApp</span>
          <span className="mt-1 block text-sm font-normal text-slate-600">Opcional y separada del catálogo. Haz clic solo si tu negocio usa videos.</span>
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {loaded && <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">{videos.length}/4</span>}
        <ChevronDown className={`text-slate-500 transition-transform ${expanded ? 'rotate-180' : ''}`} size={20}/>
      </span>
    </button>
    {expanded && <div id={`agent-video-library-${companyId}`} className="mt-5 border-t border-slate-100 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-600">Sube hasta 4 videos MP4 (máximo 1:30 y 16 MB) para que el agente pueda elegirlos o enviarlos manualmente desde el chat. Si no agregas videos, el agente no recibe una lista.</p>
        <Button disabled={!dirty || saving || videos.length > 4} onClick={() => void save()}>{saving ? 'Guardando…' : 'Guardar cambios'}</Button>
      </div>
      {loading && <p role="status" className="mt-4 text-sm text-slate-500">Cargando videos…</p>}
      {!loading && loaded && <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(280px,0.8fr)]">
        {videos.length > 0
          ? <div className="grid gap-4 2xl:grid-cols-2">
            {videos.map((video, i) => {
              const draft = editingVideoId === video.id ? editingDraft : null;
              return <article key={video.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div className="relative aspect-video bg-slate-100">
                  {(video.preview_url || video.url)
                    ? <video src={video.preview_url || video.url} controls muted playsInline preload="metadata" aria-label={`Vista previa de ${video.title}`} className="h-full w-full object-cover"/>
                    : <div className="grid h-full place-items-center text-slate-400"><Video size={34}/></div>}
                  <span className="absolute left-3 top-3 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white">{video.uploaded ? 'MP4 guardado' : 'Enlace anterior'}</span>
                </div>
                <div className="grid gap-3 p-4">
                  {draft ? <form className="grid gap-3" onSubmit={event => { event.preventDefault(); void save(pendingVideos); }}>
                    <label className="text-sm font-bold text-sabero-navy">Título
                      <input className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal" value={draft.title} maxLength={80} disabled={saving}
                        onChange={event => setEditingDraft(draft => draft ? { ...draft, title: event.target.value } : draft)}/>
                    </label>
                    <label className="text-sm font-bold text-sabero-navy">Descripción
                      <textarea rows={2} maxLength={300} value={draft.description} disabled={saving} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal"
                        onChange={event => setEditingDraft(draft => draft ? { ...draft, description: event.target.value } : draft)}/>
                      <span className="block text-right text-xs font-normal text-slate-500">{draft.description.length}/300</span>
                    </label>
                    <label className="text-sm font-bold text-sabero-navy">¿Cuándo enviarlo?
                      <textarea rows={2} maxLength={240} value={draft.when} disabled={saving} className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal"
                        onChange={event => setEditingDraft(draft => draft ? { ...draft, when: event.target.value } : draft)}/>
                    </label>
                    {video.url && <a className="break-all text-xs text-teal-700 underline" href={video.url} target="_blank" rel="noreferrer">Abrir enlace MP4 anterior</a>}
                    <div className="flex flex-wrap gap-2">
                      <button type="submit" disabled={saving || !dirty} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar video'}</button>
                      <button type="button" disabled={saving} onClick={() => { setEditingVideoId(null); setEditingDraft(null); setError(''); }}
                        className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">Cancelar</button>
                    </div>
                  </form> : <>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide text-slate-500">Video {i + 1}</p>
                      <h4 className="mt-1 break-words font-bold text-sabero-navy">{video.title || 'Sin título'}</h4>
                    </div>
                    <p className="break-words text-sm text-slate-600"><span className="font-semibold text-slate-700">Descripción:</span> {video.description || 'Sin descripción'}</p>
                    <p className="break-words text-sm text-slate-600"><span className="font-semibold text-slate-700">Cuándo enviarlo:</span> {video.when || 'Sin condición configurada'}</p>
                    {video.url && <a className="break-all text-xs text-teal-700 underline" href={video.url} target="_blank" rel="noreferrer">Abrir enlace MP4 anterior</a>}
                    <div className="flex items-center gap-2 border-t border-slate-100 pt-3">
                      <button type="button" disabled={saving} onClick={() => {
                        setEditingVideoId(video.id);
                        setEditingDraft({ title: video.title, description: video.description, when: video.when });
                        setUploadFormOpen(false);
                        setError('');
                      }} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-700 disabled:opacity-50"><Pencil size={15}/>Editar</button>
                      <button type="button" disabled={saving} className="flex items-center gap-2 rounded-xl border border-red-100 px-3 py-2 text-sm font-bold text-sabero-crimson disabled:opacity-50" onClick={() => void remove(video)}><Trash2 size={16}/>Eliminar</button>
                    </div>
                  </>}
                </div>
              </article>;
            })}
          </div>
          : <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
            <Video className="mx-auto text-slate-400" size={28}/><p className="mt-2 font-semibold text-slate-700">Aún no hay videos guardados</p>
            <p className="mt-1 text-sm text-slate-500">Agrega solo los videos que quieras usar en WhatsApp.</p>
          </div>}
        <div className="min-w-0">
          {uploadFormOpen && videos.length < 4 ? <form className="grid gap-3 rounded-2xl border border-dashed border-teal-300 bg-teal-50/30 p-4" onSubmit={event => { event.preventDefault(); void upload(); }}>
            <h4 className="font-bold text-sabero-navy">Agregar video · {videos.length + 1}/4</h4>
            <label className="text-sm font-bold text-sabero-navy">Archivo MP4
              <input ref={uploadInput} className="mt-1 block w-full text-sm font-normal" type="file" accept="video/mp4,.mp4" disabled={saving || checkingFile || videos.length >= 4}
                onChange={event => { void selectFile(event.target.files?.[0] || null); }}/>
              <span className="mt-1 block text-xs font-normal text-slate-500">Máximo 1:30 y 16 MB.</span>
              {checkingFile && <span role="status" className="mt-1 block text-xs font-normal text-slate-500">Revisando duración…</span>}
              {duration !== null && <span className="mt-1 block text-xs font-normal text-emerald-700">Duración verificada: {videoDurationLabel(duration)}</span>}
            </label>
            <label className="text-sm font-bold text-sabero-navy">Título
              <input className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal" maxLength={80} value={title} disabled={saving || videos.length >= 4} onChange={event => setTitle(event.target.value)}/>
            </label>
            <label className="text-sm font-bold text-sabero-navy">Descripción
              <textarea className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal" rows={2} maxLength={300} value={description} disabled={saving || videos.length >= 4} onChange={event => setDescription(event.target.value)}/>
              <span className="block text-right text-xs font-normal text-slate-500">{description.length}/300</span>
            </label>
            <label className="text-sm font-bold text-sabero-navy">¿Cuándo enviarlo?
              <textarea className="mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 font-normal" rows={2} maxLength={240} value={when} disabled={saving || videos.length >= 4} onChange={event => setWhen(event.target.value)}/>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={saving || checkingFile || videos.length >= 4 || !file || !title.trim() || !when.trim()}><Plus size={16}/>{saving ? 'Subiendo…' : 'Subir a la biblioteca'}</Button>
              <button type="button" disabled={saving} onClick={() => {
                setUploadFormOpen(false);
                setFile(null); setDuration(null); setTitle(''); setDescription(''); setWhen('');
                if (uploadInput.current) uploadInput.current.value = '';
                setError('');
              }} className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 disabled:opacity-50">Cancelar</button>
            </div>
          </form> : videos.length < 4 && !editingVideoId && <button type="button" onClick={() => { setUploadFormOpen(true); setError(''); }}
            className="flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-teal-300 bg-teal-50/30 p-5 text-sm font-bold text-teal-800 hover:bg-teal-50">
            <Plus size={18}/>Agregar video · {videos.length + 1}/4
          </button>}
        </div>
      </div>}
      {videos.length > 4 && <p className="mt-3 text-sm text-amber-800">Hay más de 4 videos ya configurados. Se conservan para no interrumpir el agente; quita los que sobren antes de guardar cambios o subir otro.</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </div>}
  </Panel>;
}

