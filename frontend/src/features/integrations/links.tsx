'use client';

import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, Cloud, ExternalLink, MessageCircle, RefreshCw, Zap } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { Button, Panel, StatusPill } from '@/components/ui';
import type { WhatsAppConnectResult, WhatsAppConnection, WhatsAppEmbeddedSignupConfig, WhatsAppNextAction, WhatsAppRecoveryCandidate, WhatsAppSignupMode } from '@/lib/integrations';
import { useUnsavedChanges } from '@/components/action-confirmation';
import { ImageReading } from './image-reading';
import { TikTokMarketing } from './tiktok-marketing';

/** Calendar queda a la vista pero sin conectar hasta que Google verifique la aplicación. Cambia a true para habilitarlo. */
const CALENDAR_AVAILABLE=false;
const CALENDAR_SOON='Disponible en 2 semanas';
type GoogleStatus={connected:boolean;drive?:boolean;calendar?:boolean;company_id?:string;connected_at?:string|null};
function describeGoogle(status:GoogleStatus){return `Empresa: ${status.company_id||'—'}${status.connected_at?` · conectado ${new Date(status.connected_at).toLocaleString('es-PE')}`:' · sin conexión guardada'}`;}

/**
 * Short videos that show the customer the one step only they can do. Set the URLs in the environment; a link appears
 * next to the instruction only when its URL exists.
 */
const HELP_VIDEOS: Partial<Record<WhatsAppNextAction['code'], string | undefined>> = {
  confirm_on_phone: process.env.NEXT_PUBLIC_WA_VIDEO_CONFIRM_ON_PHONE,
  register_pin: process.env.NEXT_PUBLIC_WA_VIDEO_REGISTER_PIN,
  complete_in_meta: process.env.NEXT_PUBLIC_WA_VIDEO_COMPLETE_IN_META,
};
const scenarioText: Record<string, string> = {
  new_number: 'Número nuevo',
  coexistence: 'WhatsApp Business del celular',
  recovery: 'Conexión anterior recuperada',
  existing_account: 'Cuenta de WhatsApp existente',
};
const availabilityText: Record<WhatsAppRecoveryCandidate['availability'], string> = {
  available: 'Disponible', yours: 'Ya es de tu empresa', recoverable: 'Recuperable', in_use: 'En uso por otra empresa de Sabero',
};

const whatsappModes: Record<WhatsAppSignupMode, { label: string; help: string }> = {
  new: { label: 'Número nuevo', help: 'Verifica tu número por SMS o llamada en Meta. Después podrás activarlo con un PIN.' },
  coexistence: { label: 'Número de la app WhatsApp Business', help: 'En Meta, elige conectar tu cuenta existente de WhatsApp Business y confirma la vinculación desde el teléfono. Podrás seguir usando la app.' },
  wame: { label: 'Vincular un número existente (WAME)', help: 'Elige esta opción si tu número ya está en WhatsApp Cloud API, incluso si antes lo usabas con Sabero. En Meta, selecciona el portafolio y comparte la cuenta que posee el número. En Meta Business Suite, asigna a Sabero las conversaciones que debe atender y comprueba la facturación de su cuenta de mensajería.' },
  legacy_migration: { label: 'Migrar desde otro proveedor (modelo anterior)', help: 'Confirma el modelo con tu proveedor actual. Coordina con él la desactivación temporal del PIN anterior si Meta la exige. En el mismo portafolio, sigue el flujo de migración de Meta con tu número comercial y verifica por SMS o llamada.' },
  reconnect: { label: 'Reconectar un número de Sabero', help: 'Selecciona el portafolio, la cuenta y el número que ya usabas en Sabero. Vuelve a conceder los permisos de gestión y mensajería.' },
};

const SUPPORT_WHATSAPP = (process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP || '').replace(/\D/g, '');

export function Links({ companyId, pushLog, reload, googleConnectionResult: oauthResult }: { companyId: string; pushLog: (m: string) => void; reload: () => void; googleConnectionResult?:{ok:boolean;message:string}|null }) {
  const [whatsappConfig, setWhatsappConfig] = useState<WhatsAppEmbeddedSignupConfig | null>(null);
  const [whatsappConnections, setWhatsappConnections] = useState<WhatsAppConnection[]>([]);
  const [whatsappBusy, setWhatsappBusy] = useState(false);
  const [registrationPin, setRegistrationPin] = useState('');
  const [choice, setChoice] = useState<{ ticket: string; candidates: WhatsAppRecoveryCandidate[] } | null>(null);
  const [instruction, setInstruction] = useState<WhatsAppNextAction | null>(null);
  const [routingChecks, setRoutingChecks] = useState<Record<string, string>>({});
  const [whatsappStatus, setWhatsappStatus] = useState('Pendiente de configuracion');
  const [crmEnabled, setCrmEnabled] = useState(false);
  const [googleConsent,setGoogleConsent] = useState(false);
  const [whatsappIssue,setWhatsappIssue]=useState('');
  const [refreshing,setRefreshing]=useState(false);
  const [googleConnected,setGoogleConnected]=useState<boolean|null>(null);
  const [googleServices,setGoogleServices]=useState<{drive:boolean;calendar:boolean}>({drive:false,calendar:false});
  const [googleInfo,setGoogleInfo]=useState('');
  const [googleStatusError,setGoogleStatusError]=useState('');
  const [googleChecking,setGoogleChecking]=useState(false);
  const [googleCheck,setGoogleCheck]=useState<{ok:boolean;message:string}|null>(null);
  /** Embedded Signup v5 session info (ids only), posted by Meta's window while the customer finishes. */
  const sessionRef = useRef<Record<string, unknown>>({});
  const signupActiveRef = useRef(false);
  useUnsavedChanges('connection-in-progress',whatsappBusy);
  const googleConnectionResult = googleStatusError ? {ok:false,message:googleStatusError}
    : oauthResult?.ok ? googleConnected===null ? {ok:false,message:'Comprobando que la conexión de Google quedó guardada para esta empresa…'}
    : googleConnected ? oauthResult : {ok:false,message:'Google terminó la autorización, pero no hay una conexión guardada para esta empresa. Vuelve a conectar Google.'}
    : oauthResult;

  useEffect(() => {
    try{
      const params=new URLSearchParams(window.location.search);
      const result=params.get('google');
      if(result==='connected')setGoogleCheck({ok:true,message:'Google quedó conectado. Pulsa "Comprobar Google Calendar" para probarlo.'});
      else if(result==='error')setGoogleCheck({ok:false,message:`Google no quedó conectado${params.get('reason')?`: ${params.get('reason')}`:''}. Vuelve a pulsar "Conectar Google" y deja marcadas todas las casillas de permisos.`});
    }catch{/* no query string */}
    void refreshGoogle();
    try{ if(new URLSearchParams(window.location.search).has('google')) window.history.replaceState(null,'',window.location.pathname); }catch{/* keep url */}
    // Cards stay current when the person comes back to the tab (e.g. after Google or Meta windows).
    const onFocus=()=>{ if(document.visibilityState!=='hidden'){ void refreshGoogle(); void loadWhatsAppState().catch(()=>undefined); } };
    window.addEventListener('focus',onFocus);
    document.addEventListener('visibilitychange',onFocus);
    void loadWhatsAppState().catch(error => failWhatsApp(error instanceof Error ? error.message : 'No se pudo consultar WhatsApp.'));
    void apiRequest<{ products: string[] }>('/platform/company')
      .then(company => setCrmEnabled(company.products.includes('crm')))
      .catch(() => setCrmEnabled(false));
    return () => { window.removeEventListener('focus',onFocus); document.removeEventListener('visibilitychange',onFocus); };
  }, []);

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      if (!signupActiveRef.current) return;
      const payload = parseWhatsAppSignupMessage(event);
      if (!payload) return;
      if (payload.event === 'FINISH' || payload.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING') {
        // v5 sends messaging_account_ids; waba_id/waba_ids are kept as a fallback for older sessions.
        sessionRef.current = {
          event: payload.event,
          phone_number_id: payload.phone_number_id,
          messaging_account_ids: payload.messagingAccountIds,
          waba_id: payload.waba_id ?? (payload.wabaIds.length === 1 ? payload.wabaIds[0] : undefined),
          is_on_biz_app: payload.isOnBusinessApp,
          business_id: payload.businessId,
          primary_waac_ids: payload.primaryWaacIds,
        };
        return;
      }
      if (payload.event === 'CANCEL' || payload.event === 'ERROR') {
        signupActiveRef.current = false;
        sessionRef.current = {};
        setWhatsappBusy(false);
        setWhatsappStatus('La conexión no se completó.');
        setWhatsappIssue(payload.event === 'CANCEL'
          ? 'La ventana de Meta se cerró antes de terminar. No se guardó ningún cambio. Puedes intentarlo nuevamente.'
          : 'Meta no pudo completar el proceso. No se guardó ningún cambio. Inténtalo de nuevo en unos minutos.');
        pushLog('WhatsApp Embedded Signup no se completó.');
      }
    };
    window.addEventListener('message', listener);
    return () => window.removeEventListener('message', listener);
  }, [pushLog]);

  useEffect(() => {
    if (!whatsappBusy || !signupActiveRef.current) return;
    const timeout = window.setTimeout(() => {
      if (!signupActiveRef.current) return;
      signupActiveRef.current = false;
      setWhatsappBusy(false);
      failWhatsApp('La autorización de Meta no terminó a tiempo. Puedes iniciar la conexión nuevamente.');
    }, 180000);
    return () => window.clearTimeout(timeout);
  }, [whatsappBusy]);

  const items = [
    ['WhatsApp Cloud API', 'Webhook, respuestas y seguimiento comercial.', Boolean(whatsappConnections.some(connection=>connection.status==='connected')||whatsappConfig?.server_configured), MessageCircle],
    ['Google Drive', 'Documentos autorizados para el conocimiento de tu agente.', googleServices.drive, Cloud],
    ['Google Calendar', 'Consulta disponibilidad y agenda reuniones.', googleServices.calendar, CalendarClock],
    ['CRM inmobiliario', 'Contactos e historial compartidos cuando el producto esta habilitado.', crmEnabled, Zap],
  ] as const;

  async function loadWhatsAppState() {
    const [config, connections] = await Promise.all([
      apiRequest<WhatsAppEmbeddedSignupConfig>('/whatsapp/connections/embedded-signup/config'),
      apiRequest<WhatsAppConnection[]>('/whatsapp/connections'),
    ]);
    setWhatsappConfig(config);
    setWhatsappConnections(connections);
    if (signupActiveRef.current) return;
    if (connections.some(connection => connection.status === 'connected')) {
      setWhatsappStatus('WhatsApp conectado.');
    } else if (connections.some(connection => connection.status === 'pending')) {
      setWhatsappStatus('Autorización guardada. Falta activar o comprobar el número.');
    } else if (config.server_configured) {
      setWhatsappStatus('WhatsApp conectado con el número configurado en el servidor.');
    } else if (!config.enabled) {
      setWhatsappStatus(`Falta configurar: ${config.missing.join(', ') || 'configuracion Meta'}.`);
    } else {
      setWhatsappStatus('Listo para conectar WhatsApp.');
    }
  }

  async function connectWhatsApp() {
    if (signupActiveRef.current) return;
    if (!whatsappConfig?.enabled || !whatsappConfig.config_id) {
      setWhatsappIssue('WhatsApp todavía no está listo para conectarse. Actualiza el estado e inténtalo de nuevo.');
      return;
    }
    setWhatsappBusy(true);
    signupActiveRef.current = true;
    sessionRef.current = {};
    setChoice(null);
    setInstruction(null);
    setWhatsappIssue('');
    setWhatsappStatus('Abriendo Meta...');
    try {
      await loadFacebookSdk(whatsappConfig.app_id, whatsappConfig.sdk_version);
      window.FB?.login((response) => {
        if (!signupActiveRef.current) return;
        const code = response.authResponse?.code;
        if (!code) {
          signupActiveRef.current = false;
          setWhatsappBusy(false);
          setWhatsappStatus('La conexión no se completó.');
          setWhatsappIssue(response.status === 'not_authorized' ? 'Meta no autorizó la conexión. Revisa los permisos de la cuenta e inténtalo nuevamente.' : 'La ventana de Meta se cerró o el proceso quedó incompleto. No se guardó ningún cambio. Inténtalo de nuevo.');
          return;
        }
        void submitCode(code);
      }, {
        config_id: whatsappConfig.config_id,
        response_type: 'code',
        override_default_response_type: true,
        // Embedded Signup v5: WhatsApp Business app onboarding (Coexistence) is on by default.
        extras: { version: 'v5' },
      });
    } catch (error) {
      signupActiveRef.current = false;
      setWhatsappBusy(false);
      failWhatsApp(error instanceof Error ? error.message : 'No se pudo iniciar Meta.');
    }
  }

  /** The code can arrive before Meta's session event; wait briefly for it. The backend also works without it. */
  async function submitCode(code: string, pin?: string) {
    for (let waited = 0; waited < 2500 && !sessionRef.current.phone_number_id; waited += 250) await new Promise(resolve => setTimeout(resolve, 250));
    setWhatsappStatus('Identificando tu número...');
    try {
      const result = await apiRequest<WhatsAppConnectResult>('/whatsapp/connections/connect', {
        method: 'POST', body: JSON.stringify({ code, session: sessionRef.current, ...(pin ? { pin } : {}) }),
      });
      applyConnectResult(result);
    } catch (error) {
      failWhatsApp(error instanceof Error ? error.message : 'No se pudo conectar el número.');
      pushLog('WhatsApp no pudo completar la conexion.');
    } finally {
      signupActiveRef.current = false;
      sessionRef.current = {};
      setWhatsappBusy(false);
    }
  }

  function applyConnectResult(result: WhatsAppConnectResult) {
    if (result.status === 'choose_number') {
      setChoice({ ticket: result.ticket, candidates: result.candidates });
      setWhatsappStatus('Elige el número que quieres conectar.');
      return;
    }
    setChoice(null);
    setWhatsappConnections(current => [result.connection, ...current.filter(item => item.id !== result.connection.id)]);
    if (result.status === 'connected') {
      setInstruction(null);
      setWhatsappIssue('');
      setWhatsappStatus(`WhatsApp conectado (${scenarioText[result.scenario] ?? 'número'}).`);
      pushLog('WhatsApp conectado.');
      reload();
    } else {
      setInstruction(result.next_action);
      setWhatsappStatus('Falta un paso para activar el número.');
    }
  }

  async function claimNumber(candidate: WhatsAppRecoveryCandidate) {
    if (!choice || whatsappBusy) return;
    setWhatsappBusy(true);
    setWhatsappIssue('');
    try {
      applyConnectResult(await apiRequest<WhatsAppConnectResult>('/whatsapp/connections/recovery/claim', {
        method: 'POST', body: JSON.stringify({ ticket: choice.ticket, phone_number_id: candidate.phone_number_id }),
      }));
    } catch (error) {
      setWhatsappIssue(error instanceof Error ? error.message : 'No se pudo conectar el número.');
    } finally { setWhatsappBusy(false); }
  }

  async function diagnoseConnection(connection: WhatsAppConnection) {
    if (whatsappBusy) return;
    setWhatsappBusy(true);
    try {
      const report = await apiRequest<{ number_ready: boolean; next_action: { message: string } }>(`/whatsapp/connections/${encodeURIComponent(connection.id)}/diagnose`, { method: 'POST' });
      setWhatsappIssue(report.number_ready ? '' : report.next_action.message);
      setWhatsappStatus(report.number_ready ? 'Todo en orden: el número puede enviar y recibir mensajes.' : 'El número aún no está listo.');
      await loadWhatsAppState();
    } catch (error) {
      setWhatsappIssue(error instanceof Error ? error.message : 'No se pudo comprobar la conexión.');
    } finally { setWhatsappBusy(false); }
  }

  async function checkWhatsAppRouting(connection: WhatsAppConnection) {
    const update = (message: string) => setRoutingChecks(current => ({ ...current, [connection.id]: message }));
    update('Consultando a Meta…');
    try {
      const routing = await apiRequest<{ status: string; roles?: string[]; is_standby?: boolean }>(
        `/whatsapp/connections/${encodeURIComponent(connection.id)}/routing`,
      );
      if (routing.status === 'configured' && routing.roles?.includes('customer_service')) {
        update('Meta confirma a Sabero como responsable de las conversaciones de atención al cliente.');
      } else if (routing.status === 'configured') {
        update(routing.is_standby
          ? 'Sabero recibe copias en espera. Asígnale Atención al cliente en Meta Business Suite para que pueda responder.'
          : 'Sabero todavía no tiene el rol de Atención al cliente. Asígnalo en Meta Business Suite.');
      } else if (routing.status === 'not_configured') {
        update('El enrutamiento está desactivado. Si varios proveedores responden a este número, asigna los responsables en Meta Business Suite.');
      } else {
        update('Meta no devolvió los roles. Comprueba el enrutamiento en Meta Business Suite y envía un mensaje de prueba.');
      }
    } catch (error) {
      update(error instanceof Error ? error.message : 'No se pudo comprobar el enrutamiento.');
    }
  }

  async function registerWhatsApp(connection: WhatsAppConnection, checkOnly = false) {
    if (whatsappBusy) return;
    setWhatsappBusy(true);
    setWhatsappIssue('');
    try {
      const updated = await apiRequest<WhatsAppConnection>(`/whatsapp/connections/${encodeURIComponent(connection.id)}/register`, {
        method: 'POST', body: JSON.stringify(checkOnly ? {} : { pin: registrationPin }),
      });
      setWhatsappConnections(current => current.map(item => item.id === updated.id ? updated : item));
      setRegistrationPin('');
      setWhatsappStatus('WhatsApp conectado y número activo en Meta.');
      pushLog('Meta confirmó la activación del número de WhatsApp.');
      reload();
    } catch (error) {
      setWhatsappIssue(error instanceof Error ? error.message : 'No se pudo activar el número.');
      setWhatsappStatus('La activación sigue pendiente.');
    } finally { setWhatsappBusy(false); }
  }

  function failWhatsApp(message:string){
    setWhatsappStatus('No se pudo conectar WhatsApp.');
    setWhatsappIssue(`${message} Inténtalo de nuevo.`);
  }

  async function refreshGoogle(){
    try{
      const status=await apiRequest<GoogleStatus>('/integrations/google/status',{cache:'no-store'});
      setGoogleConnected(status.connected);setGoogleServices({drive:Boolean(status.drive),calendar:Boolean(status.calendar)});setGoogleInfo(describeGoogle(status));
      setGoogleStatusError('');
      return status.connected;
    }catch{
      setGoogleConnected(null);setGoogleInfo('');
      setGoogleStatusError('No se pudo consultar la conexión guardada de Google. Pulsa Actualizar para volver a comprobarla.');
      return null;
    }
  }

  async function refreshConnections(){
    setRefreshing(true);
    try{
      const results=await Promise.allSettled([loadWhatsAppState(),refreshGoogle()]);
      if(results[0].status==='rejected')throw results[0].reason;
      pushLog('Estado de vinculaciones actualizado.');reload();}
    catch(error){failWhatsApp(error instanceof Error?error.message:'No se pudo actualizar WhatsApp.');}
    finally{setRefreshing(false);}
  }

  /** Drive pide un permiso no sensible (sin advertencia de Google); Calendar pide permisos que Google marca como sensibles. */
  function connectGoogle(kind:'drive'|'calendar'){
    window.location.assign(`/api/v1/integrations/google/start?company_id=${encodeURIComponent(companyId)}&kind=${kind}`);
  }

  async function checkGoogle(){
    setGoogleChecking(true);setGoogleCheck(null);
    try {
      await refreshGoogle();
      setGoogleCheck(await apiRequest<{ok:boolean;message:string}>('/integrations/google/check'));
    }catch{setGoogleCheck({ok:false,message:'No se pudo comprobar Google Calendar. Inténtalo de nuevo.'});}
    finally{setGoogleChecking(false);}
  }

  return (
    <div className="grid gap-6">
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">Vinculaciones</p>
            <h2 className="mt-2 text-3xl font-black tracking-[-0.03em] text-sabero-navy">Canales del agente</h2>
          </div>
          <Button disabled={refreshing||whatsappBusy} onClick={() => void refreshConnections()}><RefreshCw className={`mr-2 h-4 w-4 ${refreshing?'animate-spin':''}`} />{refreshing?'Actualizando…':'Actualizar'}</Button>
        </div>
      </Panel>
      <div className="grid gap-4 lg:grid-cols-2">
        {items.map(([name, description, active, Icon]) => (
          <Panel key={name} className="flex items-start justify-between gap-5">
            <div className="flex gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-2xl bg-sabero-navy text-white"><Icon className="h-6 w-6" /></div>
              <div>
                <h3 className="text-xl font-black text-sabero-navy">{name}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-600">{description}</p>
                {name==='Google Calendar'&&googleInfo&&<p className="mt-1 text-xs text-slate-400">{googleInfo}</p>}
              </div>
            </div>
            <StatusPill active={active} label={name==='Google Calendar'&&!CALENDAR_AVAILABLE&&!active ? CALENDAR_SOON : name.startsWith('Google') ? googleConnected===null?'Sin comprobar':active?'Vinculado':'Sin vincular' : name==='CRM inmobiliario' ? active?'Habilitado':'No habilitado' : active?'Conectado':'Sin vincular'} />
          </Panel>
        ))}
      </div>
      <TikTokMarketing />
      <Panel>
        <div className="mb-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-slate-700"><h3 className="font-bold text-sabero-navy">Antes de conectar Google</h3><p>Drive permite usar los archivos que selecciones como conocimiento del agente. Sus fragmentos relevantes pueden enviarse a DeepSeek para redactar respuestas para tus clientes. Calendar permite consultar disponibilidad y crear reuniones confirmadas. Se conectan por separado y la conexión es opcional. Calendar estará disponible en unas 2 semanas; Drive ya se puede conectar.</p><p className="mt-2">Selecciona solo información autorizada para ese uso. Puedes revocar los permisos desde tu cuenta de Google; las copias ya indexadas se eliminan por separado. <a className="font-semibold text-sabero-electric underline" href="/privacy" target="_blank" rel="noopener noreferrer">Ver política de privacidad</a>.</p><label className="mt-3 flex items-start gap-3"><input className="mt-1" type="checkbox" checked={googleConsent} onChange={event=>setGoogleConsent(event.target.checked)}/><span>He leído y autorizo el uso descrito de los datos de Google para las funciones que active.</span></label></div>
        <section className="mb-5 space-y-3">
          <p className="text-sm text-slate-700">Pulsa «Conectar mi WhatsApp», inicia sesión en Meta y elige tu cuenta. Sabero detecta si tu número es nuevo, de la app WhatsApp Business, de un proveedor anterior o de una conexión previa, y lo configura solo.</p>
          {instruction && instruction.code !== 'none' && (
            <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
              <p>{instruction.message}</p>
              {HELP_VIDEOS[instruction.code] && <a className="mt-2 inline-block font-semibold underline" href={HELP_VIDEOS[instruction.code]} target="_blank" rel="noreferrer">Ver video paso a paso</a>}
            </div>
          )}
          {choice && (
            <div className="rounded-xl border border-slate-200 p-4" role="group" aria-label="Números encontrados">
              <h3 className="font-bold">Números que autorizaste en Meta</h3>
              <ul className="mt-3 space-y-2">
                {choice.candidates.map(item => (
                  <li key={item.phone_number_id} className="flex flex-wrap items-center gap-3 text-sm">
                    <span className="font-semibold">{item.display_phone_number || item.phone_number_id}</span>
                    <span className="text-slate-600">{item.verified_name} · {availabilityText[item.availability]}</span>
                    <Button type="button" disabled={whatsappBusy || item.availability === 'in_use'} onClick={() => void claimNumber(item)}>Conectar este número</Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {whatsappConnections.map(connection => {
            const number = connection.display_phone_number || connection.phone_number_id;
            if (connection.status !== 'pending') {
              return <div key={connection.id} className="text-sm">
                <span>{number} · {connection.status === 'connected' ? 'Conectado' : 'Disponible para reconectar'}</span>
                {connection.status === 'connected' && (
                  <Button type="button" variant="ghost" onClick={() => void checkWhatsAppRouting(connection)}>Comprobar enrutamiento</Button>
                )}
                {connection.status === 'connected' && (
                  <Button type="button" variant="ghost" disabled={whatsappBusy} onClick={() => void diagnoseConnection(connection)}>Verificar conexión</Button>
                )}
                {routingChecks[connection.id] && <p role="status">{routingChecks[connection.id]}</p>}
                {routingChecks[connection.id] && !routingChecks[connection.id].startsWith('Meta confirma') && !routingChecks[connection.id].startsWith('Consultando') && (
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-slate-700">
                    <li>Abre Meta Business Suite con la cuenta de tu empresa y entra en la configuración de WhatsApp de este número.</li>
                    <li>Busca la sección de enrutamiento de conversaciones (los nombres pueden variar según tu cuenta de Meta).</li>
                    <li>Asigna a Sabero el rol de Atención al cliente y guarda los cambios.</li>
                    <li>Vuelve aquí y pulsa «Comprobar enrutamiento», luego envía un mensaje de prueba al número.</li>
                  </ol>
                )}
              </div>;
            }
            const needsPin = !connection.signup_mode || connection.signup_mode === 'new' || connection.signup_mode === 'legacy_migration';
            return <form key={connection.id} className="rounded-xl border border-amber-200 bg-amber-50 p-4" onSubmit={event => { event.preventDefault(); void registerWhatsApp(connection, !needsPin); }}>
              <h3 className="font-bold">{number} · Pendiente</h3>
              {needsPin ? <>
                <p className="mt-2 text-sm">Elige y conserva un PIN de seis dígitos para la verificación en dos pasos. Meta envía el código de verificación del teléfono por separado.</p>
                <label className="mt-3 block text-sm font-semibold">PIN de seis dígitos<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{6}" maxLength={6} required value={registrationPin} onChange={event => setRegistrationPin(event.target.value.replace(/\D/g, '').slice(0, 6))} className="ml-3 rounded border border-slate-300 px-3 py-2" /></label>
              </> : <p className="mt-2 text-sm">{whatsappModes[connection.signup_mode!].help}</p>}
              <div className="mt-3 flex flex-wrap gap-3">
                {needsPin && <Button type="submit" disabled={whatsappBusy || !/^\d{6}$/.test(registrationPin)}>Activar número</Button>}
                <Button type="button" variant="ghost" disabled={whatsappBusy} onClick={() => void registerWhatsApp(connection, true)}>Comprobar activación</Button>
              </div>
            </form>;
          })}
          <a className="text-sm font-semibold underline" href="https://business.facebook.com/latest/whatsapp_manager/" target="_blank" rel="noreferrer">Abrir Administrador de WhatsApp</a>
          <div className="rounded-xl border border-slate-200 p-4 text-sm">
            <p className="font-semibold text-sabero-navy">¿Necesitas ayuda para vincular tu número con Facebook (Meta)?</p>
            <a className="mt-2 inline-flex min-h-10 items-center rounded-full bg-emerald-600 px-4 font-semibold text-white" href={`https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent('Hola, necesito ayuda para vincular mi número de WhatsApp con Facebook (Meta).')}`} target="_blank" rel="noreferrer"><MessageCircle className="mr-2 h-4 w-4"/>Pedir ayuda por WhatsApp</a>
          </div>
        </section>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-3">
          <Button className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" onClick={() => void connectWhatsApp()} disabled={whatsappBusy || !whatsappConfig?.enabled}>
            <MessageCircle className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />{whatsappBusy ? 'Conectando...' : 'Conectar mi WhatsApp'}
          </Button>
          <Button className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" disabled={!googleConsent} onClick={()=>connectGoogle('drive')}>
            <Cloud className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />{googleServices.drive?'Reconectar Google Drive':'Conectar Google Drive'}
          </Button>
          <Button className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" disabled={!googleConsent||(!CALENDAR_AVAILABLE&&!googleServices.calendar)} onClick={()=>connectGoogle('calendar')}>
            <CalendarClock className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />{!CALENDAR_AVAILABLE&&!googleServices.calendar?`Google Calendar: ${CALENDAR_SOON.toLowerCase()}`:googleServices.calendar?'Reconectar Google Calendar':'Conectar Google Calendar'}
          </Button>
          <Button variant="ghost" className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" disabled={googleChecking||(!CALENDAR_AVAILABLE&&!googleServices.calendar)} onClick={()=>void checkGoogle()}><CalendarClock className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2"/>{googleChecking?'Comprobando…':'Comprobar Google Calendar'}</Button>
          <Button
            variant="ghost"
            className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm"
            onClick={() => window.open('https://calendar.google.com/calendar/u/0/r', '_blank', 'noopener,noreferrer')}
          >
            <ExternalLink className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />Abrir Google Calendar
          </Button>
        </div>
        {googleCheck&&<div role={googleCheck.ok?'status':'alert'} className={`mt-4 border p-4 text-sm leading-6 ${googleCheck.ok?'border-blue-200 bg-blue-50 text-blue-900':'border-amber-200 bg-amber-50 text-amber-900'}`}>{googleCheck.message}</div>}
        <div role={whatsappIssue?'alert':'status'} className={`mt-4 rounded-2xl border px-4 py-4 text-sm ${whatsappIssue?'border-rose-200 bg-rose-50 text-rose-800':whatsappConnections.some(connection=>connection.status==='connected')?'border-emerald-200 bg-emerald-50 text-emerald-800':'border-slate-200 bg-slate-50 text-slate-600'}`}>
          <div className="flex items-start gap-3">{whatsappIssue?<AlertCircle className="mt-0.5 h-5 w-5 shrink-0"/>:<CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0"/>}<div className="min-w-0 flex-1"><p className="font-bold">{whatsappStatus}{whatsappConnections[0]&&<span className="ml-2 text-sabero-navy">{whatsappConnections[0].verified_name || whatsappConnections[0].display_phone_number || whatsappConnections[0].phone_number_id}</span>}</p>{whatsappIssue&&<p className="mt-1 font-normal leading-6">{whatsappIssue}</p>}{accountAlerts(whatsappConnections[0]).map(text=><p key={text} className="mt-1 font-normal leading-6 text-amber-800">{text}</p>)}</div></div>
          {whatsappIssue&&<Button variant="ghost" className="mt-4" disabled={whatsappBusy||refreshing} onClick={()=>void (whatsappConfig?.enabled?connectWhatsApp():refreshConnections())}><RefreshCw className="mr-2 h-4 w-4"/>Intentar de nuevo</Button>}
        </div>
        {googleConnectionResult&&<div role={googleConnectionResult.ok?'status':'alert'} className={`mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 text-sm ${googleConnectionResult.ok?'border-emerald-200 bg-emerald-50 text-emerald-800':'border-amber-200 bg-amber-50 text-amber-900'}`}><div className="flex items-start gap-3">{googleConnectionResult.ok?<CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0"/>:<AlertCircle className="mt-0.5 h-5 w-5 shrink-0"/>}<p className="leading-6">{googleConnectionResult.message}</p></div>{!googleConnectionResult.ok&&<Button variant="ghost" disabled={!googleConsent} onClick={()=>connectGoogle(googleServices.drive&&!googleServices.calendar?'drive':'calendar')}><RefreshCw className="mr-2 h-4 w-4"/>Intentar de nuevo</Button>}</div>}
      </Panel>
      <ImageReading pushLog={pushLog} />
    </div>
  );
}

function loadFacebookSdk(appId: string, version: string) {
  return new Promise<void>((resolve, reject) => {
    if (window.FB) {
      resolve();
      return;
    }

    window.fbAsyncInit = () => {
      window.FB?.init({
        appId,
        autoLogAppEvents: true,
        xfbml: true,
        version,
      });
      resolve();
    };

    if (document.getElementById('facebook-jssdk')) {
      const timer = window.setInterval(() => {
        if (window.FB) {
          window.clearInterval(timer);
          resolve();
        }
      }, 100);
      window.setTimeout(() => {
        window.clearInterval(timer);
        if (!window.FB) reject(new Error('El SDK de Facebook no termino de cargar.'));
      }, 10000);
      return;
    }

    const script = document.createElement('script');
    script.id = 'facebook-jssdk';
    script.async = true;
    script.defer = true;
    script.crossOrigin = 'anonymous';
    script.src = 'https://connect.facebook.net/en_US/sdk.js';
    script.onerror = () => reject(new Error('No se pudo cargar el SDK de Facebook.'));
    document.body.appendChild(script);
  });
}

function parseWhatsAppSignupMessage(event: MessageEvent) {
  if (!isAllowedMetaOrigin(event.origin)) return null;
  if (typeof event.data !== 'string') return null;

  try {
    const parsed = JSON.parse(event.data) as {
      type?: string;
      event?: string;
      data?: Record<string, unknown>;
    };

    if (parsed.type !== 'WA_EMBEDDED_SIGNUP' || !parsed.data || typeof parsed.data !== 'object') {
      return null;
    }

    return {
      event: typeof parsed.event === 'string' ? parsed.event : undefined,
      status: typeof parsed.data.status === 'string' ? parsed.data.status : undefined,
      waba_id: typeof parsed.data.waba_id === 'string' ? parsed.data.waba_id : undefined,
      messagingAccountIds: parseMetaIds(parsed.data.messaging_account_ids),
      wabaIds: parseMetaIds(parsed.data.waba_ids),
      isOnBusinessApp: parsed.data.is_on_biz_app === true,
      businessId: typeof parsed.data.business_id === 'string' ? parsed.data.business_id : undefined,
      primaryWaacIds: parseMetaIds(parsed.data.primary_waac_ids),
      phone_number_id: typeof parsed.data.phone_number_id === 'string' ? parsed.data.phone_number_id : undefined,
    };
  } catch {
    return null;
  }
}

/** Warnings Meta sent about the WhatsApp account itself (restrictions, violations, scheduled ban). Shown only when present. */
function accountAlerts(connection?: WhatsAppConnection): string[] {
  const state = connection?.account_state;
  if (!state) return [];
  const alerts: string[] = [];
  const restrictions = state.restrictions as { items?: unknown[] } | undefined;
  if (restrictions?.items?.length) alerts.push('Meta aplicó una restricción a tu cuenta de WhatsApp. Revisa el Administrador de WhatsApp en Meta.');
  if (state.violation) alerts.push('Meta notificó una infracción en tu cuenta de WhatsApp. Revisa las políticas en el Administrador de WhatsApp.');
  const ban = state.ban as { state?: string } | undefined;
  if (ban?.state && ban.state !== 'NONE') alerts.push('Tu cuenta de WhatsApp tiene un aviso de deshabilitación de Meta. Revisa el Administrador de WhatsApp.');
  return alerts;
}

function parseMetaIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((id): id is string => typeof id === 'string' && /^\d+$/.test(id)))];
}

function isAllowedMetaOrigin(origin: string) {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && (
      url.hostname === 'facebook.com' ||
      url.hostname.endsWith('.facebook.com')
    );
  } catch {
    return false;
  }
}


