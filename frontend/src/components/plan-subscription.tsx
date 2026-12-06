'use client';

import {useState} from 'react';
import {apiRequest} from '@/lib/api';
import {publicPlans} from '@/content/plans';
import {Button} from './ui';
import {ReviewModal} from './review-modal';
import {IzipayCheckout, submitIzipayForm, type CheckoutResponse, type EmbeddedCheckout} from './izipay-checkout';

/** `onlyPlan` limits the choice to the plan in force: it can only be renewed until it ends. */
export function PlanSubscription({owner,onClose,onPaid,onlyPlan}: {owner:boolean;onClose:()=>void;onPaid:()=>void;onlyPlan?:string}) {
  const [checkout,setCheckout] = useState<EmbeddedCheckout|null>(null);
  const [busy,setBusy] = useState('');
  const [error,setError] = useState('');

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

  return (
    <ReviewModal title={onlyPlan ? 'Renueva tu plan' : 'Elige un plan'} onClose={onClose} busy={Boolean(busy)} className="max-w-3xl">
      {checkout ? <IzipayCheckout checkout={checkout} onBack={()=>setCheckout(null)} onPaid={onPaid} backLabel="Volver a los planes"/> : <>
        <p className="text-sm leading-6 text-slate-600">{owner ? 'Izipay confirma el pago y reactiva las secciones y el agente en tu misma cuenta.' : 'El propietario de tu empresa puede contratar un plan para reactivar el acceso.'}</p>
        {error&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {owner&&<div className="mt-5 grid gap-3 sm:grid-cols-2">
          {publicPlans.filter(plan=>plan.price>0&&(!onlyPlan||plan.id===onlyPlan)).map(plan=>(
            <article key={plan.id} className="flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4">
              <div className="flex flex-wrap justify-between gap-2">
                <h2 className="font-bold text-sabero-navy">{plan.name}</h2>
                <p className="text-sm font-semibold text-sabero-navy">US${plan.price} / mes</p>
              </div>
              <p className="text-sm text-slate-600">{plan.contacts} · {plan.images} · {plan.support.title}</p>
              <Button disabled={Boolean(busy)} className="mt-auto" onClick={()=>void choose(plan.id)}>{busy===plan.id?'Abriendo Izipay…':`${onlyPlan?'Renovar':'Contratar'} ${plan.name}`}</Button>
            </article>
          ))}
        </div>}
      </>}
    </ReviewModal>
  );
}
