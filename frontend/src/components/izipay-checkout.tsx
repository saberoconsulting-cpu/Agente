'use client';

import {useEffect, useRef, useState} from 'react';
import {apiRequest} from '@/lib/api';
import {Button} from '@/components/ui';

export type EmbeddedCheckout = {formToken: string; publicKey: string; mode: 'TEST' | 'PRODUCTION'};
export type CheckoutResponse = {checkout?: Record<string,string>; embeddedCheckout?: EmbeddedCheckout};

export function submitIzipayForm(fields: Record<string,string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = 'https://secure.micuentaweb.pe/vads-payment/';
  form.hidden = true;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
  form.remove();
}
type Krypton = {
  setFormConfig(config: {formToken: string}): Promise<unknown>;
  attachForm(selector: string): Promise<{result: {formId: string}}>;
  showForm(id: string): Promise<unknown>;
  onSubmit(handler: (data: {rawClientAnswer: string; hash: string}) => boolean): void;
};
const sdkPath = 'https://static.micuentaweb.pe/static/js/krypton-client/V4.0/';
let sdk: Promise<Krypton> | undefined;

function loadCheckout(publicKey: string) {
  sdk ??= new Promise<Krypton>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = sdkPath + 'stable/kr-payment-form.min.js';
    script.setAttribute('kr-public-key', publicKey);
    script.setAttribute('kr-language', 'es-PE');
    script.onload = () => {
      const kr = (window as Window & {KR?: Krypton}).KR;
      if (!kr) {
        script.remove();
        reject(new Error('Izipay SDK unavailable'));
        return;
      }
      const theme = document.createElement('script');
      theme.src = sdkPath + 'ext/classic.js';
      theme.onload = () => resolve(kr);
      theme.onerror = () => {
        theme.remove();
        script.remove();
        reject(new Error('Izipay theme unavailable'));
      };
      document.head.append(theme);
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Izipay SDK unavailable'));
    };
    document.head.append(script);
  }).catch(error => {
    sdk = undefined;
    throw error;
  });
  return sdk;
}

export function IzipayCheckout({checkout, onBack, onPaid, backLabel = 'Volver al registro', compact = false}: {checkout: EmbeddedCheckout; onBack: () => void; onPaid: () => void; backLabel?: string; compact?: boolean}) {
  const [message, setMessage] = useState('Cargando Izipay…');
  const paid = useRef(onPaid);
  paid.current = onPaid;

  useEffect(() => {
    let active = true;
    void loadCheckout(checkout.publicKey).then(async kr => {
      if (!active) return;
      await kr.setFormConfig({formToken: checkout.formToken});
      if (!active) return;
      kr.onSubmit(result => {
        if (!active) return false;
        setMessage('Verificando el pago…');
        void apiRequest<{paid: boolean}>('/platform/izipay/result', {
          method: 'POST',
          body: JSON.stringify({'kr-answer': result.rawClientAnswer, 'kr-hash': result.hash}),
        }).then(response => {
          if (!active) return;
          if (response.paid) paid.current();
          else setMessage('Izipay no confirmó el pago. Puedes volver al paso anterior para reintentarlo.');
        }).catch(() => {
          if (active) setMessage('No pudimos verificar el resultado. Consulta el estado de la solicitud antes de reintentar.');
        });
        return false;
      });
      const {result} = await kr.attachForm('#izipay-embedded-form');
      if (!active) return;
      await kr.showForm(result.formId);
      if (active) setMessage('');
    }).catch(() => {
      if (active) setMessage('No pudimos abrir Izipay. Vuelve al paso anterior para reintentarlo.');
    });
    return () => {active = false;};
  }, [checkout]);

  if (compact) {
    return (
      <section className="mx-auto w-full max-w-md">
        <link rel="stylesheet" href={sdkPath + 'ext/classic-reset.css'}/>
        {message && <p role="status" className="mb-3 text-center text-sm text-slate-600">{message}</p>}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_8px_30px_rgba(15,23,42,0.06)] sm:p-5"><div id="izipay-embedded-form"><div className="kr-embedded"/></div></div>
        <div className="mt-4 flex justify-center"><Button variant="ghost" onClick={onBack}>{backLabel}</Button></div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-xl px-5 py-8">
      <link rel="stylesheet" href={sdkPath + 'ext/classic-reset.css'}/>
      <h1 className="text-3xl font-black text-sabero-navy">{checkout.mode === 'TEST' ? 'Pago de prueba con Izipay' : 'Paga en USD con Izipay'}</h1>
      {checkout.mode === 'TEST' && <p className="mt-2 text-sm text-slate-600">Usa una tarjeta de prueba para simular el pago en USD.</p>}
      {message && <p role="status" className="mt-4 text-sm text-slate-600">{message}</p>}
      <div id="izipay-embedded-form" className="mt-6"><div className="kr-embedded"/></div>
      <Button variant="ghost" className="mt-6" onClick={onBack}>{backLabel}</Button>
    </section>
  );
}
