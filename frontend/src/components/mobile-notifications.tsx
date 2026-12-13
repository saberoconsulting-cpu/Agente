'use client';

import { useEffect, useState } from 'react';
import { Bell } from 'lucide-react';
import { apiRequest } from '@/lib/api';

function decodeKey(value: string) {
  const padded = `${value.replace(/-/g, '+').replace(/_/g, '/')}${'='.repeat((4 - value.length % 4) % 4)}`;
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

export function MobileNotifications() {
  const [enabled, setEnabled] = useState(false);
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return;
    setAvailable(true);
    void navigator.serviceWorker.getRegistration('/push-sw.js').then(async registration => {
      setEnabled(Boolean(await registration?.pushManager.getSubscription()));
    }).catch(() => undefined);
  }, []);

  async function toggle() {
    setBusy(true); setMessage('');
    try {
      const registration = await navigator.serviceWorker.register('/push-sw.js');
      const current = await registration.pushManager.getSubscription();
      if (current) {
        await apiRequest('/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint: current.endpoint }) });
        await current.unsubscribe();
        setEnabled(false);
        setMessage('Avisos desactivados en este dispositivo.');
        return;
      }
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Permite las notificaciones en tu navegador para activar los avisos.');
      const { publicKey } = await apiRequest<{ publicKey: string }>('/push/public-key');
      if (!publicKey) throw new Error('Los avisos móviles aún no están configurados.');
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeKey(publicKey) });
      try { await apiRequest('/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription.toJSON()) }); }
      catch (error) { await subscription.unsubscribe(); throw error; }
      setEnabled(true);
      setMessage('Avisos activados en este dispositivo.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'No se pudieron configurar los avisos.'); }
    finally { setBusy(false); }
  }

  return <div className="border-t border-white/10 pt-3">
    <button type="button" disabled={!available || busy} onClick={() => void toggle()} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-4 py-2 text-left text-sm font-semibold text-blue-100 hover:bg-white/10 disabled:opacity-50">
      <Bell className="h-5 w-5 shrink-0" /><span>{enabled ? 'Desactivar avisos móviles' : 'Activar avisos móviles'}</span>
    </button>
    {message && <p role="status" className="px-4 pb-2 text-xs text-blue-100">{message}</p>}
    {!available && <p className="px-4 pb-2 text-xs text-blue-100">En iPhone, abre SABERO desde la pantalla de inicio para activar los avisos.</p>}
  </div>;
}
