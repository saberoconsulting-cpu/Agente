import { publicPlans, type PublicPlan } from '@/content/plans';
import { planFromRow, type PlanRow } from './plan-rows';

const REVALIDATE_SECONDS = 300;

/**
 * Plans in force, read on the server so titles, descriptions and structured data show the prices the administrator
 * really set. Pages that call this are regenerated every few minutes; if the backend cannot be reached (for example while
 * the image is being built) the built-in plans are used, so a build never depends on a running backend.
 */
export async function fetchPlans(): Promise<PublicPlan[]> {
  const target = process.env.NEXT_PUBLIC_API_PROXY_TARGET || 'http://127.0.0.1:3001';
  try {
    const response = await fetch(`${target}/api/v1/platform/plans`, { next: { revalidate: REVALIDATE_SECONDS }, signal: AbortSignal.timeout(3000) });
    if (!response.ok) return publicPlans;
    const data = (await response.json()) as { plans?: PlanRow[] | null };
    return Array.isArray(data.plans) && data.plans.length ? data.plans.map(planFromRow) : publicPlans;
  } catch {
    return publicPlans;
  }
}

/** Lowest monthly price among paid plans, or null if there are none. */
export function lowestPaidPrice(plans: PublicPlan[]): number | null {
  const prices = plans.filter(plan => plan.price > 0).map(plan => plan.price);
  return prices.length ? Math.min(...prices) : null;
}

export const formatUsd = (price: number) => `US$${Number.isInteger(price) ? price : price.toFixed(2)}`;
