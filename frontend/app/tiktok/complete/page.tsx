'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function TikTokComplete() {
  const [status, setStatus] = useState<'connected' | 'error' | null>(null);
  useEffect(() => {
    const status = new URLSearchParams(window.location.search).get('status') === 'connected' ? 'connected' : 'error';
    setStatus(status);
    if (window.opener && !window.opener.closed) {
      window.opener.postMessage({ type: 'sabero:tiktok-oauth', status }, window.location.origin);
      window.close();
    }
  }, []);

  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
    <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-lg">
      <h1 className="text-xl font-bold text-sabero-navy">Conexión de TikTok</h1>
      <p className="mt-2 text-sm text-slate-600">{status === 'connected' ? 'La cuenta quedó conectada. Puedes volver a Sabero.' : status === 'error' ? 'TikTok no confirmó la conexión. Vuelve a Sabero e inténtalo de nuevo.' : 'Comprobando autorización…'}</p>
      <Link className="mt-5 inline-block rounded-lg bg-sabero-navy px-4 py-2 font-semibold text-white" href="/">Volver al CRM</Link>
    </div>
  </main>;
}
