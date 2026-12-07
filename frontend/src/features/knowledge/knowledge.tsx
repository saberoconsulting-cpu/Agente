'use client';

import { DeleteRecordButton, Pagination, usePagination } from '@/components/list-controls';
import { useCallback, useEffect, useState } from 'react';
import { Cloud, FileText, RefreshCw } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import type { DriveFile } from '@/lib/types';
import { Button, Panel, StatusPill } from '@/components/ui';
import type { PickerConfig, PickerDocument } from '@/lib/integrations';
import { useUnsavedChanges } from '@/components/action-confirmation';

export function Knowledge({ companyId, files, reload, pushLog }: { companyId: string; files: DriveFile[]; reload: (id?: string) => Promise<void>; pushLog: (m: string) => void }) {
  const [pickerConfig, setPickerConfig] = useState<PickerConfig | null>(null);
  const [pickerReady, setPickerReady] = useState(false);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [dataConsent,setDataConsent] = useState(false);
  const [pickerError,setPickerError] = useState('');
  const [pickerAttempt,setPickerAttempt] = useState(0);
  useUnsavedChanges('drive-connection-in-progress',pickerBusy);

  useEffect(() => {
    if (!files.some(file => file.sync_status === 'pending' || file.sync_status === 'syncing')) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try { await reload(companyId); } catch { /* Retry transient connection failures on the next poll. */ }
      if (!cancelled) timer = setTimeout(refresh, 3000);
    };
    timer = setTimeout(refresh, 3000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [companyId, files, reload]);

  const handlePickerSelection = useCallback(async (data: { action: string; docs?: PickerDocument[] }) => {
    if (data.action !== window.google.picker.Action.PICKED && data.action !== window.google.picker.Action.CANCEL) return;
    if (data.action !== window.google.picker.Action.PICKED) {
      setPickerBusy(false);
      setPickerError('El selector de Google Drive se cerró antes de elegir documentos. No se guardó ningún cambio. Inténtalo de nuevo cuando estés listo.');
      return;
    }

    try {
      for (const doc of data.docs || []) {
        await apiRequest('/google-drive/files', {
          method: 'POST',
          body: JSON.stringify({
            company_id: companyId,
            google_file_id: doc.id,
            name: doc.name,
            mime_type: doc.mimeType,
            web_view_link: doc.url,
          }),
        });
        pushLog(`Documento autorizado: ${doc.name}.`);
      }
      setPickerError('');
      await reload(companyId);
    } catch (error) {
      setPickerError(`${error instanceof Error?error.message:'No se pudieron guardar los documentos seleccionados.'} Inténtalo de nuevo.`);
    } finally {
      setPickerBusy(false);
    }
  }, [companyId, pushLog, reload]);

  const openPicker = useCallback((config: PickerConfig, token: string) => {
    const view = new window.google.picker.DocsView()
      .setIncludeFolders(false)
      .setMimeTypes([
        'application/pdf',
        'application/vnd.google-apps.document',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      ].join(','));

    new window.google.picker.PickerBuilder()
      .setDeveloperKey(config.developer_key)
      .setAppId(config.app_id)
      .setOrigin(window.location.origin)
      .setOAuthToken(token)
      .setCallback((data: { action: string; docs?: PickerDocument[] }) => {
        void handlePickerSelection(data);
      })
      .addView(view)
      .enableFeature(window.google.picker.Feature.MULTISELECT_ENABLED)
      .build()
      .setVisible(true);
  }, [handlePickerSelection]);

  const waitForGoogleLibraries = useCallback((cancelledRef: { current: boolean }) => {
    const timeout=window.setTimeout(()=>{
      window.clearInterval(timer);
      if(!cancelledRef.current)setPickerError('No se pudo cargar el selector de Google. Revisa tu conexión o los bloqueadores del navegador y vuelve a intentarlo.');
    },20000);
    const timer = window.setInterval(() => {
      if (cancelledRef.current) {
        window.clearInterval(timer);
        return;
      }

      if (!window.gapi) return;

      window.clearInterval(timer);
      window.gapi.load('picker', () => {
        if(cancelledRef.current)return;
        window.clearTimeout(timeout);
        setPickerError('');
        setPickerReady(true);
        pushLog('Google Picker listo para seleccionar documentos.');
      });
    }, 200);
    return ()=>{window.clearInterval(timer);window.clearTimeout(timeout);};
  }, [pushLog]);

  useEffect(() => {
    const cancelledRef = { current: false };
    let stopWaiting:(()=>void)|undefined;
    setPickerConfig(null);setPickerError('');setPickerReady(false);

    async function loadPicker() {
      const config = await apiRequest<PickerConfig>(`/integrations/google/picker-config?company_id=${companyId}`,{cache:'no-store'});
      if (cancelledRef.current) return;
      setPickerConfig(config);

      if (!config.enabled || !config.client_id) {
        setPickerError('La conexión de documentos necesita una revisión de configuración. Contacta al administrador.');
        return;
      }

      stopWaiting=waitForGoogleLibraries(cancelledRef);
    }

    void loadPicker().catch((error: unknown)=>{if(!cancelledRef.current)setPickerError(error instanceof Error ? error.message : 'No se pudo consultar la conexión con Google. Vuelve a intentarlo.');});

    return () => {
      cancelledRef.current = true;
      stopWaiting?.();
    };
  }, [companyId, pushLog, waitForGoogleLibraries,pickerAttempt]);

  async function selectFiles() {
    if (!dataConsent) return;
    if (!pickerConfig?.enabled || !pickerReady || pickerBusy) {
      pushLog('Google Picker todavia no esta listo.');
      return;
    }

    setPickerError('');
    setPickerBusy(true);
    try {
      const permission = await apiRequest<{ access_token: string }>('/integrations/google/picker-token', { cache: 'no-store' });
      openPicker(pickerConfig, permission.access_token);
    } catch (error) {
      setPickerBusy(false);
      setPickerError(error instanceof Error ? error.message : 'No se pudo abrir Drive. Revisa la conexión de Google en Conexiones.');
    }
  }

  async function syncAll() {
    if (!files.length) {
      pushLog('Primero selecciona documentos de Drive; no hay archivos para sincronizar.');
      return;
    }

    setSyncing(true);
    try {
      await apiRequest(`/google-drive/sync?company_id=${companyId}`, { method: 'POST' });
      pushLog('Sincronizacion Drive ejecutada.');
      await reload(companyId);
    } finally {
      setSyncing(false);
    }
  }
  const pagination=usePagination(files);
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.22em] text-sabero-crimson">BASE DE CONOCIMIENTO</p>
          <h2 className="mt-2 text-3xl font-black text-sabero-navy">Documentos autorizados</h2>
        </div>
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:gap-3">
          <Button className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" onClick={selectFiles} disabled={!dataConsent || !pickerReady || pickerBusy}>
            <Cloud className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />{pickerBusy ? 'Abriendo Drive...' : 'Seleccionar documentos'}
          </Button>
          <Button variant="ghost" className="!min-h-12 !px-2 text-center text-xs leading-tight sm:!px-4 sm:text-sm" onClick={syncAll} disabled={!dataConsent || syncing}>
            <RefreshCw className="mr-1.5 h-4 w-4 shrink-0 sm:mr-2" />{syncing ? 'Sincronizando...' : 'Sincronizar Drive'}
          </Button>
        </div>
      </div>
      <div className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-slate-700"><p>El texto de los archivos seleccionados se guardará como conocimiento del agente. Sus fragmentos relevantes pueden enviarse a DeepSeek para generar respuestas y mostrarse a tus clientes por WhatsApp. No selecciones contenido confidencial ni datos que no estés autorizado a comunicar. <a href="/privacy" target="_blank" rel="noopener noreferrer" className="text-sabero-electric underline">Política de privacidad</a>.</p><label className="mt-3 flex items-start gap-3"><input type="checkbox" className="mt-1" checked={dataConsent} onChange={event=>setDataConsent(event.target.checked)}/><span>Autorizo este uso de los documentos que seleccione.</span></label></div>
      <div className="mt-5 grid gap-3 md:grid-cols-3">
        {[
          ['1', 'Selecciona documentos', 'PDF, Google Docs o DOCX desde Drive.'],
          ['2', 'Autoriza acceso', 'Google permite leer solo archivos elegidos.'],
          ['3', 'Actualiza el conocimiento', 'Tu agente podrá consultar los documentos autorizados.'],
        ].map(([step, title, text]) => (
          <div key={step} className="rounded-2xl border border-sabero-electric/20 bg-blue-50 p-4">
            <h3 className="mt-2 font-black text-sabero-navy">{title}</h3>
            <p className="mt-1 text-sm font-semibold text-slate-600">{text}</p>
          </div>
        ))}
      </div>
      {pickerError?<div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"><p>{pickerError}</p><Button variant="ghost" onClick={()=>setPickerAttempt(value=>value+1)}>Reintentar conexión</Button></div>:!pickerReady&&<p role="status" className="mt-4 text-sm text-slate-500">Preparando el selector de Google…</p>}
      {files.some(file => file.sync_status === 'pending' || file.sync_status === 'syncing') && <p role="status" className="mt-4 text-sm text-slate-600">Preparando documentos para el agente. El estado se actualiza automáticamente.</p>}
      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200">
        {files.length === 0 ? (
          <div className="p-8 text-center">
            <FileText className="mx-auto h-10 w-10 text-sabero-electric" />
            <p className="mt-3 font-black text-sabero-navy">Todavia no hay documentos autorizados.</p>
            <p className="mt-2 text-sm font-semibold text-slate-500">Primero usa “Seleccionar documentos”; luego presiona “Sincronizar Drive”.</p>
          </div>
        ) : pagination.items.map((file) => (
          <div key={file.id} className="flex items-center justify-between border-b border-slate-200 p-4 last:border-0">
            <div>
              <p className="font-black text-sabero-navy">{file.name}</p>
              <p className="text-sm text-slate-500">{file.mime_type}</p>
            </div>
            <div className="flex items-center gap-2"><StatusPill active={file.sync_status === 'indexed'} label={file.sync_status}/><DeleteRecordButton resource="files" id={file.id} name={file.name} reload={()=>reload(companyId)}/></div>
          </div>
        ))}
      </div>
      <Pagination {...pagination} label="documentos"/>
    </Panel>
  );
}


