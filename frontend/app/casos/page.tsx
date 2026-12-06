import type { Metadata } from 'next';
import { PublicRoute } from '@/components/public-route';

export const metadata: Metadata = {
  title: 'Historias de negocios en Latinoamérica | SABERO AI',
  description: 'Historias ilustrativas de negocios que atienden pedidos, reservas y clientes por WhatsApp con SABERO AI.',
  alternates: { canonical: '/casos' },
};

export default function CasosPage() {
  return <PublicRoute view="casos" />;
}
