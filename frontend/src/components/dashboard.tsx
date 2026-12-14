'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Bot, Brain, Building2, CalendarClock, CreditCard, ShoppingBag, KeyRound, Link2, LockKeyhole, LogOut, MessageSquareText, Menu, Settings2, Target, Users, Gauge, RefreshCw, X } from 'lucide-react';
import { Companies } from '@/features/dashboard/companies';
import { RecordPermissions } from '@/components/list-controls';
import { AccessRequests } from '@/features/dashboard/access-requests';
import { PlansAdmin } from '@/features/dashboard/plans-admin';
import { SettingsFrame } from '@/components/settings-frame';
import { LegalLinks } from '@/components/legal-links';
import Script from 'next/script';
import Image from 'next/image';
import { Templates } from '@/features/templates/templates';
import { Contacts } from '@/features/dashboard/contacts';
import { Usage } from '@/features/dashboard/usage';
import { apiRequest, clearToken, SessionUser, TRIAL_ENDED_EVENT } from '@/lib/api';
import type { AgentSettings, DashboardSummary, DriveFile, Opportunity, OpportunityFollowupDraft } from '@/lib/types';
import { Button, StatusPill } from '@/components/ui';
import { Access, AgentConfig, Analytics, Knowledge, Links, Opportunities, Overview } from '@/features/dashboard/views';
import { useActionConfirmation } from '@/components/action-confirmation';
import { PlanSubscription } from './plan-subscription';
import { Catalog } from '@/features/catalog/catalog';
import { MyPlan, PlanCountdown, type PlanInfo, type PlanUsage } from '@/features/dashboard/my-plan';
import { MobileNotifications } from './mobile-notifications';

const views = [
  ['companies', 'Empresas · SABERO', Building2],
  ['requests', 'Solicitudes de acceso', Users],
  ['plansadmin', 'Planes y precios', CreditCard],
  ['overview', 'Inicio', Bot],
  ['contacts', 'Contactos', Users],
  ['opportunities', 'Oportunidades', Target],
  ['analytics', 'Resultados', BarChart3],
  ['usage', 'Consumo de IA', Gauge],
  ['links', 'Conexiones', Link2],
  ['templates', 'Plantillas', MessageSquareText],
  ['knowledge', 'Conocimiento', Brain],
  ['agent', 'Agente comercial', Settings2],
  ['catalog', 'Catálogo', ShoppingBag],
  ['plan', 'Mi plan', CreditCard],
  ['access', 'Accesos', KeyRound],
] as const;

export function DashboardApp({ onLogout }: { onLogout: () => void }) {
  const { confirm, confirmDiscard, hasUnsavedChanges, resetDirty } = useActionConfirmation();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [requestedView, setView] = useState<(typeof views)[number][0]>('overview');
  const [clock, setClock] = useState(Date.now);
  const [showPlans, setShowPlans] = useState(false);
  const [paymentConfirmed, setPaymentConfirmed] = useState(false);
  const [planInfo, setPlanInfo] = useState<PlanInfo | null>(null);
  const [planLoading, setPlanLoading] = useState(true);
  const [planUsage, setPlanUsage] = useState<PlanUsage | null>(null);
  const [showRenew, setShowRenew] = useState(false);
  const [renewPlan, setRenewPlan] = useState<string | undefined>();
  const [renewalNotice, setRenewalNotice] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [platformAdmin, setPlatformAdmin] = useState(false);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [users, setUsers] = useState<SessionUser[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [followupDrafts, setFollowupDrafts] = useState<OpportunityFollowupDraft[]>([]);
  const [focusedOpportunity, setFocusedOpportunity] = useState<string | null>(null);
  const [googleConnectionResult, setGoogleConnectionResult] = useState<{ok:boolean;message:string}|null>(null);
  const companyId = user?.company_id || 'sabero';
  const trialEnd = user?.trial_expires_at ? Date.parse(user.trial_expires_at) : Infinity;
  const trialExpired = trialEnd <= clock;
  // Hasta conocer la sesión (y si la prueba terminó) no se monta ninguna sección que pida datos al servidor.
  const view = !user || trialExpired ? 'overview' : requestedView;

  const pushLog = useCallback((message: string) => {
    setLog((items) => [`${new Date().toLocaleTimeString()}  ${message}`, ...items].slice(0, 12));
    if (/guardad|actualizad|configurad|agregad|cread|autorizad|activad|conectad/i.test(message)
      && !/no se pudo|error|pendiente|todav[ií]a no/i.test(message)) setSavedNotice(message);
  }, []);

  const loadSummary = useCallback(async () => {
    setSummary(await apiRequest<DashboardSummary>('/dashboard/summary'));
  }, []);

  const loadSettings = useCallback(async (id = companyId) => {
    setSettings(await apiRequest<AgentSettings>(`/agent-settings?company_id=${id}`));
  }, [companyId]);

  const loadFiles = useCallback(async (id = companyId) => {
    setFiles(await apiRequest<DriveFile[]>(`/google-drive/files?company_id=${id}`));
  }, [companyId]);

  const loadUsers = useCallback(async (id = companyId) => {
    setUsers(await apiRequest<SessionUser[]>(`/auth/users?company_id=${id}`));
  }, [companyId]);

  const loadOpportunities = useCallback(async () => {
    setOpportunities(await apiRequest<Opportunity[]>('/opportunities'));
  }, []);

  const loadFollowupDrafts = useCallback(async () => {
    setFollowupDrafts(await apiRequest<OpportunityFollowupDraft[]>('/opportunities/followup-drafts?status=pending'));
  }, []);

  const bootstrap = useCallback(async () => {
    const current = await apiRequest<SessionUser>('/auth/me');
    setUser(current);
    setClock(Date.now());
    if (current.trial_expires_at && Date.parse(current.trial_expires_at) <= Date.now()) {
      await loadSummary();
      return;
    }
    const results = await Promise.allSettled([
      loadSummary(),
      loadSettings(current.company_id),
      loadFiles(current.company_id),
      loadUsers(current.company_id),
      loadOpportunities(),
      loadFollowupDrafts(),
    ]);
    if (results.some(result => result.status === 'rejected')) throw new Error('Algunos datos no se pudieron cargar. Actualiza para volver a intentarlo.');
  }, [loadSummary, loadSettings, loadFiles, loadUsers, loadOpportunities, loadFollowupDrafts]);

  const loadPlan = useCallback(async () => {
    try { const info = await apiRequest<PlanInfo>('/platform/plan'); setPlanInfo(info); return info; }
    catch { return null; }
    finally { setPlanLoading(false); }
  }, []);

  useEffect(() => { if (user) void loadPlan(); }, [user, loadPlan]);
  useEffect(() => {
    if (!user || trialExpired) { setPlanUsage(null); return; }
    let active=true;
    const refresh=()=>void apiRequest<PlanUsage>('/plan-usage').then(value=>{if(active)setPlanUsage(value);}).catch(()=>undefined);
    refresh();
    const timer=setInterval(refresh,60000);
    return ()=>{active=false;clearInterval(timer);};
  }, [user, trialExpired, view]);

  // After paying, the platform extends the plan within seconds: keep checking until the end date moves.
  const watchRenewal = useCallback((previousEnd: string | null) => {
    setRenewalNotice('Pago confirmado. Estamos actualizando tu plan; en unos segundos verás la nueva fecha.');
    let tries = 0;
    const poll = window.setInterval(async () => {
      tries += 1;
      const info = await loadPlan();
      if ((info && info.expires_at !== previousEnd) || tries >= 24) {
        window.clearInterval(poll);
        if (info && info.expires_at !== previousEnd) { setRenewalNotice('Tu plan se renovó correctamente.'); void bootstrap().catch(() => {}); }
        else setRenewalNotice('El pago está confirmado. Si no ves el cambio en unos minutos, actualiza la página.');
      }
    }, 5000);
  }, [loadPlan, bootstrap]);

  useEffect(() => {
    void bootstrap().catch(reason => setError(reason instanceof Error ? reason.message : 'No se pudo cargar el panel.'));
  }, [bootstrap]);

  useEffect(() => {
    if (!Number.isFinite(trialEnd)) return;
    if (trialExpired) {
      setView('overview');
      const poll = window.setInterval(() => void apiRequest<SessionUser>('/auth/me').then(current => {
        if (!current.trial_expires_at || Date.parse(current.trial_expires_at) > Date.now()) void bootstrap().catch(() => {});
      }).catch(() => {}), 5000);
      return () => window.clearInterval(poll);
    }
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(0, trialEnd - Date.now()));
    return () => window.clearTimeout(timer);
  }, [bootstrap, trialEnd, trialExpired]);

  // Si el servidor avisa que la prueba terminó, se actualiza la sesión en silencio y se muestran los planes.
  useEffect(() => {
    const onEnded = () => { setError(''); void bootstrap().catch(() => {}); };
    window.addEventListener(TRIAL_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(TRIAL_ENDED_EVENT, onEnded);
  }, [bootstrap]);

  // En cuanto la prueba termina (al entrar o con la sesión abierta) se abre la elección de plan.
  useEffect(() => {
    if (trialExpired && !paymentConfirmed) setShowPlans(true);
  }, [trialExpired, paymentConfirmed]);

  useEffect(() => {
    void apiRequest<{ platform_admin: boolean }>('/platform/capabilities').then(capabilities => {
      setPlatformAdmin(capabilities.platform_admin);
      if (capabilities.platform_admin) setView(current=>current==='overview'?'companies':current);
    }).catch(() => setPlatformAdmin(false));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('tiktok')) {
      setView('links');
      pushLog(params.get('tiktok') === 'connected' ? 'TikTok autorizó la conexión. Selecciona las cuentas publicitarias de tu empresa.' : 'TikTok no completó la autorización. Revisa la conexión e inténtalo de nuevo.');
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (params.get('view') === 'opportunities') {
      setView('opportunities');
      window.history.replaceState({}, '', window.location.pathname);
    }
    const googleStatus = params.get('google');
    if (!googleStatus) return;
    const connected=googleStatus === 'connected';
    const message=connected?'Google se conectó correctamente. Los permisos quedaron guardados de forma segura.':`Google no pudo completar la conexión${params.get('reason')?`: ${params.get('reason')}`:''}. Inténtalo de nuevo.`;
    setGoogleConnectionResult({ok:connected,message});
    pushLog(connected ? 'Google conectado correctamente. Tokens guardados cifrados.' : message);
    setView('links');
    window.history.replaceState({}, '', window.location.pathname);
  }, [pushLog]);

  const reloadCommercial = useCallback(async () => {
    await Promise.all([loadSummary(), loadOpportunities(), loadFollowupDrafts()]);
  }, [loadSummary, loadOpportunities, loadFollowupDrafts]);

  const refresh = async () => {
    setLoading(true); setError('');
    try { await bootstrap(); } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo actualizar.'); }
    finally { setLoading(false); }
  };

  const signOut = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } finally {
      clearToken();
    }
    onLogout();
  }, [onLogout]);

  const navigateTo = useCallback(async (nextView: (typeof views)[number][0]) => {
    if (trialExpired && nextView !== 'overview') {
      setMenuOpen(false);
      setShowPlans(true);
      return;
    }
    if (nextView === view) {
      setMenuOpen(false);
      return;
    }
    const canLeave = await confirmDiscard();
    if (!canLeave) return;
    setView(nextView);
    setMenuOpen(false);
  }, [confirmDiscard, trialExpired, view]);

  const requestSignOut = useCallback(async () => {
    const accepted = await confirm({
      title: '¿Quieres cerrar tu sesión?',
      description: hasUnsavedChanges
        ? 'Tienes cambios sin guardar. Al cerrar sesión se perderán y tendrás que volver a ingresar para continuar.'
        : 'Saldrás de tu centro comercial IA. Podrás volver a ingresar con tu correo y contraseña.',
      confirmLabel: 'Sí, cerrar sesión',
      cancelLabel: 'Quedarme aquí',
      tone: 'danger',
      icon: 'logout',
    });
    if (!accepted) return;
    resetDirty();
    await signOut();
  }, [confirm, hasUnsavedChanges, resetDirty, signOut]);

  const activeTitle = useMemo(() => views.find(([key]) => key === view)?.[1], [view]);
  const canOperate = Boolean(user && ['owner', 'admin'].includes(user.role));

  return (
    <RecordPermissions.Provider value={user}><main className={`dashboard-app min-h-screen bg-[#f6f7f9] ${['companies','requests','plansadmin','links','knowledge','agent','access','templates','contacts'].includes(view) ? 'platform-shell' : ''}`}>
      {savedNotice && <div className="fixed inset-0 z-[100] grid place-items-center bg-slate-950/50 p-4" role="presentation" onClick={()=>setSavedNotice(null)}>
        <div role="dialog" aria-modal="true" aria-labelledby="saved-title" className="w-full max-w-sm rounded-3xl bg-white p-6 text-center shadow-2xl" onClick={event=>event.stopPropagation()}>
          <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-100 text-2xl font-bold text-emerald-700">✓</div>
          <h2 id="saved-title" className="mt-4 text-xl font-bold text-sabero-navy">Guardado con éxito</h2>
          <p className="mt-2 text-sm text-slate-600">{savedNotice}</p>
          <button type="button" autoFocus onClick={()=>setSavedNotice(null)} className="mt-6 min-h-11 w-full rounded-xl bg-sabero-navy px-4 font-bold text-white">Entendido</button>
        </div>
      </div>}
      {menuOpen && (
        <button
          type="button"
          aria-label="Cerrar menu"
          onClick={() => setMenuOpen(false)}
          className="fixed inset-0 z-30 bg-sabero-ink/60 backdrop-blur-sm xl:hidden"
        />
      )}
      <aside
        className={`dashboard-sidebar fixed inset-y-0 left-0 z-40 flex w-64 flex-col overflow-hidden bg-sabero-navy p-4 text-white shadow-enterprise transition-[width,transform] duration-200 motion-reduce:transition-none xl:translate-x-0 ${sidebarCollapsed ? 'xl:w-20' : 'xl:w-64'} ${menuOpen ? 'translate-x-0' : '-translate-x-full'}`}
      >
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className={`dashboard-brand ${sidebarCollapsed ? 'xl:hidden' : ''}`}><div className="dashboard-brand-logo"><Image src="/bots.png" alt="Asistente SABERO" width={48} height={48} priority /></div><p className="dashboard-brand-label">SABERO AI</p></div>
          <button type="button" aria-label={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'} aria-expanded={!sidebarCollapsed} aria-controls="dashboard-navigation" title={sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'} onClick={() => setSidebarCollapsed(value => !value)} className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl text-blue-100 hover:bg-white/10 xl:grid"><Menu className="h-5 w-5" /></button>
          <button
            type="button"
            aria-label="Cerrar menu"
            onClick={() => setMenuOpen(false)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15 text-blue-100 transition hover:bg-white/10 xl:hidden"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav id="dashboard-navigation" className="dashboard-navigation mt-5 min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain">
          {views.filter(([key]) => (!['companies','requests','plansadmin'].includes(key) || platformAdmin) && (key !== 'catalog' || settings?.settings?.catalog_enabled)).map(([key, label, Icon]) => (
            <div key={key} className={sidebarCollapsed ? 'xl:[&>p]:hidden' : ''}>
            {key === 'companies' && <p className="mb-3 px-4 text-xs font-semibold uppercase tracking-wider text-blue-200/70">Administración</p>}
            {key === 'overview' && platformAdmin && <p className="mb-3 mt-5 px-4 text-xs font-semibold uppercase tracking-wider text-blue-200/70">Mi empresa</p>}
            {key === 'links' && <p className="mb-3 mt-5 px-4 text-xs font-semibold uppercase tracking-wider text-blue-200/70">Configuración</p>}
            <button
              key={key}
              aria-label={trialExpired && key !== 'overview' ? `${label} bloqueado` : label}
              aria-current={view === key ? 'page' : undefined}
              title={sidebarCollapsed ? label : undefined}
              onClick={() => void navigateTo(key)}
              className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2.5 text-left text-sm font-semibold transition-colors ${sidebarCollapsed ? 'xl:justify-center xl:px-0' : ''} ${view === key ? 'bg-sabero-electric text-white' : trialExpired ? 'text-blue-100/65 hover:bg-white/10' : 'text-blue-100 hover:bg-white/10'}`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className={sidebarCollapsed ? 'xl:hidden' : ''}>{label}</span>
              {trialExpired && key !== 'overview' && <LockKeyhole aria-hidden="true" className={`ml-auto h-4 w-4 shrink-0 ${sidebarCollapsed ? 'xl:hidden' : ''}`} />}
            </button>
            </div>
          ))}
        </nav>
        {user && ['owner', 'admin'].includes(user.role) && <MobileNotifications />}
        <button type="button" onClick={()=>void requestSignOut()} title="Cerrar sesión" aria-label="Cerrar sesión" className={`mt-4 flex min-h-11 shrink-0 items-center gap-3 rounded-xl border-t border-white/10 px-4 text-sm text-blue-200 hover:bg-white/10 ${sidebarCollapsed?'xl:justify-center xl:px-0':''}`}><LogOut className="h-5 w-5 shrink-0"/><span className={sidebarCollapsed?'xl:hidden':''}>Cerrar sesión</span></button>
      </aside>
      <section className={`min-w-0 overflow-x-clip transition-[padding] duration-200 motion-reduce:transition-none ${sidebarCollapsed ? 'xl:pl-20' : 'xl:pl-64'}`}>
        <header className={`sticky top-0 z-20 border-b border-slate-200/70 bg-white/86 px-5 py-4 backdrop-blur xl:px-10 ${['companies','requests','plansadmin','overview','links','knowledge','agent','access','templates'].includes(view)?'xl:hidden':''}`}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Abrir menu"
                onClick={() => setMenuOpen(true)}
                className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-slate-200 bg-white text-sabero-navy transition hover:border-sabero-electric hover:text-sabero-electric xl:hidden"
              >
                <Menu className="h-5 w-5" />
              </button>
              {!['companies','requests','plansadmin','overview','links','knowledge','agent','access','templates'].includes(view)&&<div className="min-w-0">
                <h1 className="text-2xl font-black tracking-[-0.04em] text-sabero-navy sm:text-3xl">{activeTitle}</h1>
              </div>}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {!['companies','requests','plansadmin','overview','links','knowledge','agent','access','templates'].includes(view)&&<Button variant="ghost" onClick={() => void refresh()} disabled={loading} aria-label="Actualizar panel"><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /></Button>}
              {!['companies','requests','plansadmin','overview','links','knowledge','agent','access','templates'].includes(view) && <StatusPill
                active={Boolean(summary?.integrations.google_connected)}
                label={!summary ? 'Cargando Google…' : summary.integrations.google_connected ? 'Google conectado' : 'Google sin vincular'}
              />}
              {!['companies','requests','plansadmin','overview','links','knowledge','agent','access','templates'].includes(view) && settings?.settings?.scheduling_enabled && <Button variant="ghost" onClick={() => window.open('https://calendar.google.com/calendar/u/0/r', '_blank', 'noopener,noreferrer')}>
                <CalendarClock className="mr-2 h-4 w-4" />Calendar
              </Button>}
            </div>
          </div>
        </header>
        <div className="grid min-w-0 gap-6 p-5 xl:p-10">
          {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</div>}
          {planUsage?.audio?.enabled && planUsage.audio.percent >= 80 && (user?.role==='owner'||user?.role==='admin') && <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
            Transcripción de audios · {planUsage.audio.percent}% utilizado. {planUsage.audio.percent>=100?'Cupo agotado. El agente solicitará texto y seguirá atendiendo.':planUsage.audio.percent>=90?'Queda un 10% o menos de cuota.':'Estás cerca del límite de tu plan.'} No se aplican cargos adicionales.
          </div>}
          {view === 'companies' && platformAdmin && <Companies adminCompanyId={companyId} />}
          {view === 'requests' && platformAdmin && <AccessRequests adminCompanyId={companyId} />}
          {view === 'plansadmin' && platformAdmin && <PlansAdmin />}
          {view === 'contacts' && <Contacts manualAudio={planUsage?.audio?.manual} onOpportunity={id => {setFocusedOpportunity(id);void navigateTo('opportunities');}} />}
          {view === 'usage' && <Usage />}
          {view === 'overview' && user && (trialExpired ? <div className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-8">
            <h1 className="text-3xl font-black text-sabero-navy">Tu panel</h1>
            <p role="status" className="mt-3 text-sm leading-6 text-slate-600">{paymentConfirmed ? 'Pago confirmado. Estamos reactivando tu cuenta.' : `${planInfo?.plan && planInfo.plan !== 'trial' ? 'Tu plan terminó' : 'Tu prueba terminó'}. Puedes consultar este resumen. Tu agente y las demás secciones se reactivarán cuando Izipay confirme el pago.`}</p>
            {!paymentConfirmed&&<Button className="mt-5" onClick={()=>setShowPlans(true)}>Ver planes</Button>}
            <dl className="mt-6 grid gap-3 sm:grid-cols-3">
              {([['Contactos',summary?.metrics.leads],['Conversaciones',summary?.metrics.conversations],['Oportunidades abiertas',summary?.opportunities?.open]] as const).map(([label,value])=><div key={label} className="rounded-2xl border border-slate-200 p-4"><dt className="text-sm text-slate-600">{label}</dt><dd className="mt-2 text-2xl font-bold text-sabero-navy">{value ?? '—'}</dd></div>)}
            </dl>
          </div> : <><PlanCountdown info={planInfo} onOpen={() => void navigateTo('plan')} /><Overview summary={summary} settings={settings} user={user} opportunities={opportunities} log={log} drafts={followupDrafts} canOperate={canOperate} reload={reloadCommercial} navigate={next => void navigateTo(next)} /></>)}
          {view === 'catalog' && <Catalog canEdit={canOperate} />}
          {view === 'plan' && <>{renewalNotice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm font-semibold text-emerald-800">{renewalNotice}</p>}<MyPlan info={planInfo} usage={planUsage} loading={planLoading} owner={user?.role === 'owner'} onRenew={plan => { setRenewPlan(plan); setShowRenew(true); }} /></>}
          {view === 'analytics' && <Analytics summary={summary} opportunities={opportunities} />}
          {view === 'knowledge' && <SettingsFrame view="knowledge"><Knowledge companyId={companyId} files={files} reload={loadFiles} pushLog={pushLog} /></SettingsFrame>}
          {view === 'agent' && <SettingsFrame view="agent"><AgentConfig companyId={companyId} settings={settings} reload={loadSettings} pushLog={pushLog} /></SettingsFrame>}
          {view === 'links' && <SettingsFrame view="links"><Links companyId={companyId} reload={reloadCommercial} pushLog={pushLog} googleConnectionResult={googleConnectionResult} /></SettingsFrame>}
          {view === 'templates' && <SettingsFrame view="templates"><Templates pushLog={pushLog} /></SettingsFrame>}
          {view === 'opportunities' && (
            <Opportunities items={opportunities} users={users} drafts={followupDrafts} canOperate={canOperate} reload={reloadCommercial} initialSelectedId={focusedOpportunity} />
          )}
          {view === 'access' && <SettingsFrame view="access"><Access users={users} companyId={companyId} reload={loadUsers} pushLog={pushLog} /></SettingsFrame>}
        </div>
        {view !== 'contacts' && <footer className="px-5 pb-8"><LegalLinks /></footer>}
      </section>
      {showPlans && trialExpired && <PlanSubscription owner={user?.role==='owner'} onClose={()=>setShowPlans(false)} onPaid={()=>{
        setShowPlans(false);
        setPaymentConfirmed(true);
        void bootstrap().catch(()=>{});
      }}/>}
      {showRenew && !trialExpired && <PlanSubscription owner={user?.role==='owner'} direct={renewPlan} renewing={Boolean(renewPlan) && renewPlan === planInfo?.plan} onClose={()=>setShowRenew(false)} onPaid={()=>{
        setShowRenew(false);
        watchRenewal(planInfo?.expires_at ?? null);
      }}/>}
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" />
      <Script src="https://apis.google.com/js/api.js" strategy="afterInteractive" />
    </main></RecordPermissions.Provider>
  );
}
