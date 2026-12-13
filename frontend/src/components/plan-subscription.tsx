'use client';

import {useEffect,useRef,useState} from 'react';
import {Loader2} from 'lucide-react';
import {apiRequest} from '@/lib/api';
import {usePlans} from '@/lib/use-plans';
import {Button} from './ui';
import {ReviewModal} from './review-modal';
import {PlanCard,PlanGrid} from './plan-card';
import {CardBrands,SecureNote} from './card-brands';
import {IzipayCheckout, submitIzipayForm, type CheckoutResponse, type EmbeddedCheckout} from './izipay-checkout';

/**
 * Plan checkout. With `direct` (a plan the person already chose) it goes straight to payment: a short summary and the
 * Izipay form, no second plan list. Without it, it lists the plans to choose from (the access ended and nothing was picked yet).
 */
export function PlanSubscription({owner,onClose,onPaid,direct,renewing=false}: {owner:boolean;onClose:()=>void;onPaid:()=>void;direct?:string;renewing?:boolean}) {
  const [checkout,setCheckout] = useState<EmbeddedCheckout|null>(null);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');
  const started = useRef(false);
  const allPlans = usePlans();
  const chosen = allPlans.find(plan=>plan.id===direct&&plan.price>0);

  async function choose(plan: string) {
    setBusy(plan);
    setError('');
    try {
      const result=await apiRequest<CheckoutResponse>('/platform/trial/checkout',{
        method:'POST',body:JSON.stringify({plan}),
      });
      if (result.embeddedCheckout) setCheckout(result.embeddedCheckout);
      else if (result.checkout) submitIzipayForm(result.checkout);
      else throw new Error('No pudimos abrir el checkout.');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No pudimos abrir el checkout.');
    } finally {
      setBusy('');
    }
  }

  useEffect(() => {
    if (!chosen || !owner || started.current) return;
    started.current = true;
    void choose(chosen.id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen?.id, owner]);

  if (chosen) {
    return (
      <ReviewModal title={`${renewing?'Renovar':'Contratar'} ${chosen.name}`} onClose={onClose} busy={Boolean(busy)} className="max-w-lg">
        <div className="mx-auto w-full max-w-md text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-slate-500">{renewing?'Renovación':'Plan mensual'}</p>
          <h2 className="mt-1 break-words text-xl font-bold text-sabero-navy">{chosen.name}</h2>
          <p className="mt-2 text-4xl font-black leading-none tracking-tight text-sabero-electric tabular-nums">{chosen.price}<span className="ml-1 text-lg"> USD</span></p>
          <p className="mt-1.5 text-xs text-slate-500">por 30 días · sin permanencia</p>
          <div className="mt-4 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-xl bg-white px-2 py-2.5 ring-1 ring-slate-200"><p className="text-[11px] text-slate-500">Contactos</p><p className="font-bold text-sabero-navy">{parseInt(chosen.contactsShort,10)}</p></div>
            <div className="rounded-xl bg-white px-2 py-2.5 ring-1 ring-slate-200"><p className="text-[11px] text-slate-500">Imágenes</p><p className="font-bold text-sabero-navy">{parseInt(chosen.imagesShort,10)}</p></div>
            {chosen.audios && <div className="rounded-xl bg-white px-2 py-2.5"><p className="text-[11px] text-slate-500">Audios transcritos</p><strong>{chosen.audios}</strong></div>}
          </div>
          <div className="mt-5"><CardBrands/><SecureNote className="mt-2.5"/></div>
        </div>
        {!owner && <p className="mt-5 text-center text-sm leading-6 text-slate-600">El propietario de tu empresa puede contratar este plan.</p>}
        {owner && checkout && <div className="mt-5"><IzipayCheckout compact checkout={checkout} onBack={onClose} onPaid={onPaid} backLabel="Cancelar"/></div>}
        {owner && !checkout && !error && <p role="status" className="mt-5 flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white py-8 text-sm font-semibold text-slate-600 shadow-sm"><Loader2 aria-hidden="true" className="h-4 w-4 animate-spin"/>Preparando tu pago seguro…</p>}
        {owner && !checkout && error && <div className="mx-auto mt-5 max-w-md">
          <p role="alert" className="rounded-xl bg-red-50 p-3 text-center text-sm text-red-800">{error}</p>
          <div className="mt-4 flex justify-center gap-3"><Button onClick={()=>void choose(chosen.id)} disabled={Boolean(busy)}>{busy?'Abriendo…':'Reintentar'}</Button><Button variant="ghost" onClick={onClose}>Cerrar</Button></div>
        </div>}
      </ReviewModal>
    );
  }

  const plans=allPlans.filter(plan=>plan.price>0);
  return (
    <ReviewModal title="Elige un plan" onClose={onClose} busy={Boolean(busy)} className="max-w-6xl">
      {checkout ? <IzipayCheckout checkout={checkout} onBack={()=>setCheckout(null)} onPaid={onPaid} backLabel="Volver a los planes"/> : <>
        <p className="text-sm leading-6 text-slate-600">{owner ? 'Izipay confirma el pago y reactiva las secciones y el agente en tu misma cuenta.' : 'El propietario de tu empresa puede contratar un plan para reactivar el acceso.'}</p>
        {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {owner&&<div className="mt-5"><PlanGrid count={plans.length}>
          {plans.map(plan=>(
            <PlanCard key={plan.id} plan={plan}>
              <Button disabled={Boolean(busy)} className="w-full" onClick={()=>void choose(plan.id)}>{busy===plan.id?'Abriendo Izipay…':`Contratar ${plan.name}`}</Button>
            </PlanCard>
          ))}
        </PlanGrid></div>}
      </>}
    </ReviewModal>
  );
}
