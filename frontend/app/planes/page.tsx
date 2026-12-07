import type { Metadata } from 'next';
import { PublicRoute } from '@/components/public-route';
import { fetchPlans } from '@/lib/server-plans';
import { breadcrumbGraph, jsonLd, pageMetadata, pages, softwareGraph } from '@/content/seo';

export const metadata: Metadata = pageMetadata({ ...pages.planes, keywords: ['planes agente WhatsApp IA', 'precio agente de ventas con IA', 'CRM WhatsApp precio'] });
export const revalidate = 300;

export default async function PlanesPage() {
  const plans = await fetchPlans();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(softwareGraph(plans)) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbGraph([{ name: 'Inicio', path: '/' }, { name: 'Planes', path: pages.planes.path }])) }} />
      <PublicRoute view="planes" />
    </>
  );
}
