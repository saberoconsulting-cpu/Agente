'use client';

import { useId } from 'react';
import { Check, ImageIcon, LifeBuoy, Users } from 'lucide-react';
import { usePlans } from '@/lib/use-plans';

/** Every plan, visible at once as selectable cards: the free trial (7 days, Básico features) and all paid plans, always enabled. */
export function PlanSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const name = useId();
  const plans = usePlans();
  return (
    <fieldset className="text-sm font-semibold text-slate-600">
      <legend>Elige cómo quieres empezar</legend>
      <p className="mt-1 text-xs font-normal leading-5 text-slate-500">La prueba gratis dura solo 7 días y trae las funciones del plan Básico. Si prefieres, puedes contratar un plan de pago desde hoy.</p>
      <div className="mt-3 grid gap-2.5">
        {plans.map(plan => {
          const selected = plan.id === value;
          const trial = plan.id === 'trial';
          return (
            <label key={plan.id} className={`relative flex cursor-pointer gap-3 rounded-2xl border p-4 transition focus-within:ring-2 focus-within:ring-sabero-electric/20 ${selected ? 'border-sabero-electric bg-sabero-mist' : 'border-slate-200 bg-slate-50 hover:border-sabero-electric/60'}`}>
              <input type="radio" name={name} value={plan.id} checked={selected} onChange={() => onChange(plan.id)} className="sr-only" />
              <span aria-hidden="true" className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border ${selected ? 'border-sabero-electric bg-sabero-electric text-white' : 'border-slate-300 bg-white'}`}>{selected && <Check className="h-3 w-3" />}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="text-base font-bold text-sabero-navy">{plan.name}{plan.highlight && <span className="ml-2 rounded-full bg-sabero-crimson px-2 py-0.5 align-middle text-[10px] font-bold uppercase text-white">Popular</span>}</span>
                  <span className="text-sm font-bold text-sabero-electric">{trial ? 'Gratis · solo 7 días' : `US$${plan.price}/mes`}</span>
                </span>
                <span className="mt-1 block text-xs font-normal leading-5 text-slate-600">{plan.tagline}</span>
                <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-sabero-navy">
                  <span className="flex items-center gap-1.5"><Users aria-hidden="true" className="h-3.5 w-3.5 text-sabero-electric" />{plan.contactsShort}</span>
                  <span className="flex items-center gap-1.5"><ImageIcon aria-hidden="true" className="h-3.5 w-3.5 text-sabero-electric" />{plan.imagesShort}</span>
                  {plan.audios && <span>{plan.audios} audios transcritos</span>}
                  <span className="flex items-center gap-1.5"><LifeBuoy aria-hidden="true" className="h-3.5 w-3.5 text-sabero-crimson" />{plan.support.title}</span>
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
