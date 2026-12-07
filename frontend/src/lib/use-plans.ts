'use client';

import { useEffect, useState } from 'react';
import { apiBase } from './api';
import { publicPlans, type PublicPlan } from '@/content/plans';
import { planFromRow, type PlanRow } from './plan-rows';

export { planFromRow };
export type { PlanRow };

let current: PublicPlan[] | null = null;
let loading: Promise<void> | null = null;
let loadedAt = 0;

function load() {
  if (!loading && Date.now() - loadedAt > 30000) {
    loading = fetch(`${apiBase()}/platform/plans`, { credentials: 'include' })
      .then(response => (response.ok ? response.json() : null))
      .then((data: { plans?: PlanRow[] | null } | null) => { if (Array.isArray(data?.plans) && data.plans.length) current = data.plans.map(planFromRow); loadedAt = Date.now(); })
      .catch(() => undefined)
      .finally(() => { loading = null; });
  }
  return loading || Promise.resolve();
}

/** Plans in force right now (what the administrator edited), or the built-in ones until they load. */
export const currentPlans = () => current || publicPlans;

export function usePlans() {
  const [plans, setPlans] = useState<PublicPlan[]>(currentPlans);
  useEffect(() => {
    let alive = true;
    void load().then(() => { if (alive) setPlans(currentPlans()); });
    return () => { alive = false; };
  }, []);
  return plans;
}
