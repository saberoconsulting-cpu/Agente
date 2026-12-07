import type { LandingPage } from './types';

/**
 * One page per target country. The shared structure is small on purpose: most of each page is country-specific
 * (currency, dial code, cities, usual payment habits and what the local business context asks of an agent), so the pages
 * are not copies of each other. No market statistics: nothing here can be checked against a source we hold.
 */
type Country = {
  slug: string;
  name: string;
  /** "en Perú", "en El Salvador": the preposition phrase used in titles. */
  inName: string;
  currency: string;
  code: string;
  symbol: string;
  dial: string;
  cities: string[];
  payments: string;
  context: string;
  sectors: { path: string; why: string }[];
  localQ: { q: string; a: string };
  related: string[];
};

const countries: Country[] = [
  {
    slug: 'peru', name: 'Perú', inName: 'en Perú', currency: 'sol peruano', code: 'PEN', symbol: 'S/', dial: '+51',
    cities: ['Lima', 'Arequipa', 'Trujillo', 'Cusco', 'Piura'],
    payments: 'transferencias bancarias y billeteras como Yape y Plin',
    context: 'En Perú es normal que un negocio pequeño reciba pedidos, reservas y consultas directamente por WhatsApp, y que el cliente pida el número de Yape o Plin para pagar. Un agente que contesta al instante y deja registrado cada contacto evita que esas conversaciones se pierdan entre mensajes personales.',
    sectors: [{ path: '/sectores/restaurantes', why: 'pastelerías, cevicherías y restaurantes con pedidos por WhatsApp' }, { path: '/sectores/inmobiliarias', why: 'corredores que atienden consultas de propiedades en Lima y provincias' }],
    localQ: { q: '¿Puedo mostrar mis precios en soles?', a: 'Sí. Eliges Perú en el catálogo y los precios se muestran en soles (PEN).' },
    related: ['/paises/ecuador', '/paises/bolivia', '/sectores/restaurantes'],
  },
  {
    slug: 'mexico', name: 'México', inName: 'en México', currency: 'peso mexicano', code: 'MXN', symbol: '$', dial: '+52',
    cities: ['Ciudad de México', 'Guadalajara', 'Monterrey', 'Puebla', 'Querétaro'],
    payments: 'transferencias SPEI, pagos en tiendas de conveniencia y plataformas como Mercado Pago',
    context: 'En México los negocios venden por WhatsApp a todo el país, desde tiendas de ropa hasta servicios profesionales, y los clientes suelen pedir los datos para una transferencia SPEI o una referencia de pago. Con un volumen de mensajes alto, responder rápido y dar seguimiento marca la diferencia entre vender o no.',
    sectors: [{ path: '/sectores/tiendas-de-moda', why: 'tiendas que venden ropa y accesorios por catálogo' }, { path: '/sectores/comercio-minorista', why: 'comercios que atienden pedidos y consultas de stock por WhatsApp' }],
    localQ: { q: '¿Puedo usar un número mexicano de WhatsApp Business?', a: 'Sí, el prefijo +52 es compatible. Registras tu número con el registro integrado de Meta, como en cualquier otro país.' },
    related: ['/paises/colombia', '/paises/guatemala', '/sectores/tiendas-de-moda'],
  },
  {
    slug: 'colombia', name: 'Colombia', inName: 'en Colombia', currency: 'peso colombiano', code: 'COP', symbol: '$', dial: '+57',
    cities: ['Bogotá', 'Medellín', 'Cali', 'Barranquilla', 'Bucaramanga'],
    payments: 'transferencias, billeteras como Nequi y Daviplata, y pagos por PSE',
    context: 'En Colombia los clientes escriben por WhatsApp para preguntar precios y disponibilidad, y muchos pagan con Nequi, Daviplata o PSE. Como los precios se manejan en cifras grandes de pesos colombianos, tener el catálogo con la moneda correcta evita confusiones.',
    sectors: [{ path: '/sectores/tecnologia-y-electronica', why: 'tiendas de tecnología con muchas consultas por modelo y precio' }, { path: '/sectores/tiendas-de-moda', why: 'marcas de ropa que venden por catálogo' }],
    localQ: { q: '¿El catálogo maneja precios en pesos colombianos?', a: 'Sí. Eliges Colombia y los precios se muestran en pesos colombianos (COP).' },
    related: ['/paises/mexico', '/paises/ecuador', '/sectores/tecnologia-y-electronica'],
  },
  {
    slug: 'chile', name: 'Chile', inName: 'en Chile', currency: 'peso chileno', code: 'CLP', symbol: '$', dial: '+56',
    cities: ['Santiago', 'Valparaíso', 'Concepción', 'La Serena', 'Temuco'],
    payments: 'transferencia electrónica y pagos con tarjeta a través de pasarelas locales',
    context: 'En Chile los clientes esperan respuestas rápidas y claras, y la transferencia electrónica es una forma de pago muy común entre pequeñas empresas. Un agente que responde fuera de horario y agenda reuniones ayuda a servicios, clínicas y comercios que no pueden tener a alguien en el teléfono todo el día.',
    sectors: [{ path: '/sectores/clinicas-y-salud', why: 'consultas y centros que coordinan horas por WhatsApp' }, { path: '/sectores/academias-y-educacion', why: 'institutos y cursos con matrícula por temporadas' }],
    localQ: { q: '¿El precio puede mostrarse sin decimales como en pesos chilenos?', a: 'El catálogo usa la moneda del país que elijas (CLP) y muestra los montos con el formato de esa moneda.' },
    related: ['/paises/peru', '/paises/bolivia', '/sectores/clinicas-y-salud'],
  },
  {
    slug: 'guatemala', name: 'Guatemala', inName: 'en Guatemala', currency: 'quetzal', code: 'GTQ', symbol: 'Q', dial: '+502',
    cities: ['Ciudad de Guatemala', 'Quetzaltenango', 'Antigua Guatemala', 'Escuintla'],
    payments: 'transferencias y depósitos bancarios, y billeteras móviles',
    context: 'En Guatemala el comercio informal y las pequeñas empresas dependen mucho de WhatsApp para vender, y el pago por depósito o transferencia bancaria sigue siendo habitual. Mostrar el precio en quetzales y responder con rapidez ayuda a que el cliente confirme antes de buscar otra opción.',
    sectors: [{ path: '/sectores/comercio-minorista', why: 'tiendas y comercios que reciben pedidos por WhatsApp' }, { path: '/sectores/restaurantes', why: 'negocios de comida con consultas de carta y reparto' }],
    localQ: { q: '¿Puedo mostrar precios en quetzales?', a: 'Sí. Eliges Guatemala en el catálogo y los precios se muestran en quetzales (GTQ).' },
    related: ['/paises/el-salvador', '/paises/mexico', '/sectores/comercio-minorista'],
  },
  {
    slug: 'panama', name: 'Panamá', inName: 'en Panamá', currency: 'dólar estadounidense (el balboa circula a la par)', code: 'USD', symbol: '$', dial: '+507',
    cities: ['Ciudad de Panamá', 'Colón', 'David', 'Santiago'],
    payments: 'transferencias ACH y aplicaciones de pago de los bancos locales, como Yappy',
    context: 'Panamá recibe a viajeros, empresas y residentes de muchos países, y sus negocios atienden a clientes que escriben a cualquier hora. Un agente que responde con rapidez resulta útil en turismo, servicios y comercio, y como se usa el dólar, el catálogo se muestra en USD.',
    sectors: [{ path: '/sectores/turismo-y-hoteles', why: 'hoteles, tours y agencias con consultas de viajeros' }, { path: '/sectores/inmobiliarias', why: 'corredores con clientes locales y del extranjero' }],
    localQ: { q: '¿El catálogo se muestra en dólares?', a: 'Sí. Eliges Panamá y los precios se muestran en dólares (USD).' },
    related: ['/paises/el-salvador', '/paises/ecuador', '/sectores/turismo-y-hoteles'],
  },
  {
    slug: 'el-salvador', name: 'El Salvador', inName: 'en El Salvador', currency: 'dólar estadounidense', code: 'USD', symbol: '$', dial: '+503',
    cities: ['San Salvador', 'Santa Ana', 'San Miguel', 'Santa Tecla'],
    payments: 'transferencias bancarias y billeteras móviles',
    context: 'En El Salvador el dólar es la moneda de uso diario, así que el catálogo y los planes se entienden sin conversiones. Las pequeñas y medianas empresas que venden por WhatsApp ganan tiempo cuando un agente responde las preguntas de precio y entrega.',
    sectors: [{ path: '/sectores/comercio-minorista', why: 'comercios con consultas de precio y entrega' }, { path: '/sectores/academias-y-educacion', why: 'institutos y academias con inscripciones' }],
    localQ: { q: '¿Los precios se muestran en dólares?', a: 'Sí. Eliges El Salvador y el catálogo muestra los precios en dólares (USD).' },
    related: ['/paises/guatemala', '/paises/panama', '/sectores/comercio-minorista'],
  },
  {
    slug: 'bolivia', name: 'Bolivia', inName: 'en Bolivia', currency: 'boliviano', code: 'BOB', symbol: 'Bs', dial: '+591',
    cities: ['La Paz', 'Santa Cruz de la Sierra', 'Cochabamba', 'El Alto', 'Sucre'],
    payments: 'transferencias y pagos con código QR de los bancos',
    context: 'En Bolivia los clientes suelen pagar con transferencia o con un código QR, y los negocios de ciudades como Santa Cruz, La Paz y Cochabamba reciben consultas por WhatsApp durante todo el día. El agente comparte tus datos de pago, mantiene el catálogo en bolivianos y deja tu atención ordenada.',
    sectors: [{ path: '/sectores/tiendas-de-moda', why: 'tiendas de ropa con catálogo en WhatsApp' }, { path: '/sectores/comercio-minorista', why: 'comercios con consultas de stock y entrega' }],
    localQ: { q: '¿Puedo configurar bolivianos como moneda?', a: 'Sí. Eliges Bolivia y los precios se muestran en bolivianos (BOB).' },
    related: ['/paises/peru', '/paises/chile', '/sectores/tiendas-de-moda'],
  },
  {
    slug: 'ecuador', name: 'Ecuador', inName: 'en Ecuador', currency: 'dólar estadounidense', code: 'USD', symbol: '$', dial: '+593',
    cities: ['Quito', 'Guayaquil', 'Cuenca', 'Ambato', 'Manta'],
    payments: 'transferencias bancarias y aplicaciones de pago de los bancos',
    context: 'Ecuador usa el dólar, lo que simplifica mostrar precios y cobrar un plan en la misma moneda. Quito, Guayaquil y Cuenca concentran negocios que atienden por WhatsApp, y un agente con IA evita que se acumulen mensajes sin responder entre una venta y otra.',
    sectors: [{ path: '/sectores/academias-y-educacion', why: 'academias e institutos con consultas de matrícula' }, { path: '/sectores/restaurantes', why: 'negocios de comida con carta y pedidos' }],
    localQ: { q: '¿Puedo pagar el plan desde Ecuador?', a: 'Los planes son mensuales y se cobran en dólares (USD) con tarjeta, así que no necesitas convertir moneda.' },
    related: ['/paises/panama', '/paises/colombia', '/sectores/academias-y-educacion'],
  },
];

const base = { group: 'pais', published: '2026-12-06', updated: '2026-12-06' } as const;

function build(c: Country): LandingPage {
  return {
    ...base,
    slug: c.slug,
    label: c.name,
    title: `Agente de ventas con IA para WhatsApp ${c.inName}`,
    description: `Agente de IA para WhatsApp pensado para negocios ${c.inName}: catálogo en ${c.code}, atención 24/7, agenda y seguimiento. Prueba gratis 7 días.`,
    h1: `Agente de ventas con IA para WhatsApp ${c.inName}`,
    eyebrow: `Latinoamérica · ${c.name}`,
    intro: `Si tu negocio ${c.inName} vende o atiende por WhatsApp, un agente con inteligencia artificial puede responder cada mensaje al momento, registrar a cada cliente y retomar las conversaciones pendientes.`,
    quick: {
      q: `¿Puedo usar un agente de ventas con IA en WhatsApp ${c.inName}?`,
      a: `Sí. Conectas el número de tu negocio (prefijo ${c.dial}) con el registro integrado de Meta, cargas tu catálogo con precios en ${c.code} y el agente atiende a tus clientes a cualquier hora. Los planes son mensuales y se cobran en dólares (USD) con tarjeta; la prueba gratis dura 7 días.`,
    },
    sections: [
      { h2: `Por qué WhatsApp importa para vender ${c.inName}`, paragraphs: [c.context] },
      {
        h2: `Lo que se adapta a tu negocio ${c.inName}`,
        bullets: [
          `Moneda del catálogo: ${c.currency} (${c.code}, ${c.symbol}).`,
          `Número de WhatsApp con prefijo ${c.dial} y registro con tu código de país.`,
          `Información de pago que tú definas, por ejemplo ${c.payments}.`,
          `Atención para clientes de ${c.cities.join(', ')} y el resto del país.`,
        ],
      },
      {
        h2: `Sectores con más sentido ${c.inName}`,
        bullets: c.sectors.map(s => `${s.why.charAt(0).toUpperCase()}${s.why.slice(1)}.`),
      },
      {
        h2: 'Cómo empezar',
        steps: ['Crea tu cuenta y activa la prueba gratis de 7 días.', 'Conecta el WhatsApp de tu negocio.', `Elige ${c.name} en tu catálogo y carga tus productos con foto.`, 'Revisa las conversaciones y ajusta las instrucciones del agente.'],
      },
    ],
    faq: [
      c.localQ,
      { q: '¿Qué pasa con los clientes que escriben de otros países?', a: 'El agente atiende cualquier mensaje que llegue a tu número, sin importar el país del cliente.' },
    ],
    related: [...c.sectors.map(s => s.path), ...c.related, '/agente-whatsapp-ia'],
    keywords: [`agente de ventas con IA ${c.inName}`, `chatbot WhatsApp ${c.name}`, `agente de WhatsApp con IA ${c.inName}`, `automatización de ventas ${c.inName}`, `bot WhatsApp Business ${c.name}`],
  };
}

export const countryPages: LandingPage[] = countries.map(build);
