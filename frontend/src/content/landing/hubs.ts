import type { LandingGroup } from './types';

/** Hub pages: one list page per group, so every landing page is one click from a page that is linked sitewide. */
export type Hub = { group: LandingGroup; path: string; title: string; description: string; h1: string; intro: string; eyebrow: string; menu: string };

export const hubs: Record<LandingGroup, Hub> = {
  solucion: {
    group: 'solucion', path: '/soluciones', menu: 'Soluciones', eyebrow: 'Soluciones',
    title: 'Soluciones de ventas con IA para WhatsApp',
    description: 'Agente de WhatsApp con IA, chatbot, vendedor virtual, CRM y automatización de ventas: elige la solución que responde a lo que tu negocio necesita.',
    h1: 'Soluciones de ventas con inteligencia artificial para WhatsApp',
    intro: 'Cada negocio llega con una necesidad distinta: atender más rápido, vender con catálogo, ordenar clientes o automatizar el seguimiento. Estas páginas explican cada caso con claridad.',
  },
  sector: {
    group: 'sector', path: '/sectores', menu: 'Sectores', eyebrow: 'Sectores',
    title: 'Agente de WhatsApp con IA por sector de negocio',
    description: 'Cómo usan un agente de WhatsApp con IA las inmobiliarias, tiendas, restaurantes, clínicas, hoteles, academias y comercios. Casos y funciones por sector.',
    h1: 'Agente de WhatsApp con IA según tu sector',
    intro: 'Un restaurante y una inmobiliaria no atienden igual. Elige tu sector para ver qué automatiza el agente y qué sigue en manos de tu equipo.',
  },
  pais: {
    group: 'pais', path: '/paises', menu: 'Países', eyebrow: 'Latinoamérica',
    title: 'Agente de ventas con IA para WhatsApp en Latinoamérica',
    description: 'Agente de ventas con IA para WhatsApp en Perú, México, Colombia, Chile, Guatemala, Panamá, El Salvador, Bolivia y Ecuador. Moneda local y atención 24/7.',
    h1: 'Agente de ventas con IA para WhatsApp en Latinoamérica',
    intro: 'SABERO AI se usa con números de WhatsApp de distintos países y con el catálogo en la moneda de cada uno. Elige tu país para ver cómo se adapta.',
  },
  guia: {
    group: 'guia', path: '/guias', menu: 'Guías', eyebrow: 'Guías',
    title: 'Guías para vender por WhatsApp con inteligencia artificial',
    description: 'Guías prácticas para automatizar ventas por WhatsApp: qué automatizar, cómo calificar prospectos, mensajes de seguimiento y cómo elegir un agente de IA.',
    h1: 'Guías para vender mejor por WhatsApp',
    intro: 'Respuestas prácticas a las dudas más comunes de quien quiere ordenar sus ventas por WhatsApp, con ejemplos que puedes aplicar hoy.',
  },
};
