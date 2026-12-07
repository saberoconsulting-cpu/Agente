import type { Metadata } from 'next';
import legal from '@/content/legal.json';
import type { PublicPlan } from '@/content/plans';

export const siteUrl = 'https://agente.saberoconsulting.com';
export const siteName = 'SABERO AI';

export const keywords = [
  'agente de WhatsApp con IA',
  'agente IA para WhatsApp',
  'chatbot WhatsApp',
  'agente de ventas IA',
  'agente de ventas con IA',
  'vendedor virtual',
  'asistente virtual WhatsApp',
  'CRM WhatsApp',
  'automatización de ventas',
  'inteligencia artificial para empresas',
  'bot WhatsApp Business',
  'agente comercial inteligente',
  'agente de ventas con IA en Latinoamérica',
  'automatizar ventas por WhatsApp',
  'SABERO AI',
  'SABERO Consulting',
];

export const pages = {
  home: {
    path: '/',
    title: 'Agente de ventas con IA para WhatsApp en Latinoamérica',
    description: 'Agente de ventas con IA para WhatsApp: atiende a tus clientes 24/7, entiende sus fotos, agenda reuniones y da seguimiento. Prueba gratis 7 días.',
  },
  planes: {
    path: '/planes',
    title: 'Planes y precios del agente de ventas con IA',
    description: 'Prueba gratis 7 días el agente de ventas en WhatsApp, con lectura de imágenes, agenda y seguimiento. Compara los planes mensuales y sus límites.',
  },
  casos: {
    path: '/casos',
    title: 'Historias de negocios que venden por WhatsApp',
    description: 'Historias ilustrativas de negocios latinoamericanos que atienden pedidos, reservas y clientes por WhatsApp con un agente de ventas con IA.',
  },
  nosotros: {
    path: '/nosotros',
    title: 'Nosotros: automatización de ventas con inteligencia artificial',
    description: 'Conoce a SABERO Consulting y cómo creamos agentes de ventas con IA que atienden WhatsApp, usan el conocimiento de tu empresa y dejan el control en tu equipo.',
  },
} as const;

export const sectors = [
  { name: 'Sector inmobiliario', text: 'Atiende consultas de propiedades, entiende las fotos que envían los interesados, califica prospectos y agenda visitas en tu calendario.' },
  { name: 'Comercio y retail', text: 'Responde por producto y precio, reconoce lo que el cliente muestra en una foto y retoma las conversaciones que se enfrían.' },
  { name: 'Salud y bienestar', text: 'Coordina citas y consultas por WhatsApp, y deja la atención clínica a tu equipo.' },
  { name: 'Turismo y servicios', text: 'Resuelve dudas frecuentes, propone horarios y confirma reservas o reuniones sin que nadie tenga que estar conectado.' },
];

export const faq = [
  {
    q: '¿Qué es un agente de ventas con IA?',
    a: 'Es un asistente que conversa con tus clientes por WhatsApp usando la información de tu negocio: responde consultas, califica prospectos, agenda reuniones y da seguimiento. Tu equipo puede tomar cualquier conversación cuando quiera.',
  },
  {
    q: '¿Cómo puedo automatizar mis ventas por WhatsApp?',
    a: 'Conectas el número de tu negocio, cargas tu catálogo y tus documentos, y el agente atiende a tus clientes a cualquier hora. Tú supervisas las conversaciones y las oportunidades desde un panel.',
  },
  {
    q: '¿Sirve para el sector inmobiliario y las ventas inmobiliarias?',
    a: 'Sí. Puede atender consultas de propiedades, entender las fotos que te envían los interesados, calificar prospectos y agendar visitas con Google Calendar, mientras tus asesores se enfocan en cerrar.',
  },
  {
    q: '¿Cuál es el mejor agente de ventas con IA para mi empresa?',
    a: 'Depende de lo que necesites. Conviene comparar si usa WhatsApp de forma oficial, si responde con el conocimiento de tu negocio, si permite que tu equipo tome el control, si da seguimiento a las oportunidades y cuánto cuesta. SABERO AI cubre esos puntos, y puedes solicitar acceso para probarlo con tu negocio.',
  },
  {
    q: '¿El agente entiende las fotos que envían mis clientes?',
    a: 'Sí. Cuando un cliente envía una imagen, el agente la interpreta y responde sobre lo que ve. Cada plan incluye una cantidad mensual de imágenes, y puedes conectar tu propia cuenta de OpenAI o Claude si prefieres.',
  },
  {
    q: '¿Cuánto cuesta el agente de ventas?',
    a: 'Los planes son mensuales y se cobran en dólares (USD) con tarjeta. El precio de cada plan depende de los contactos e imágenes que incluye y del nivel de soporte; los valores vigentes están en la página de planes. Todos incluyen el agente de ventas en WhatsApp y puedes empezar con 7 días gratis.',
  },
];

const organization = {
  '@type': 'Organization',
  '@id': `${siteUrl}/#organization`,
  name: legal.operator,
  url: siteUrl,
  logo: `${siteUrl}/logo.png`,
  email: legal.email,
};

export const absolute = (path: string) => `${siteUrl}${path === '/' ? '' : path}`;

export const countries = ['Perú', 'México', 'Colombia', 'Chile', 'Guatemala', 'Panamá', 'El Salvador', 'Bolivia', 'Ecuador'];

/** Metadata for an indexable page: unique title and description, canonical, Open Graph and Twitter card. */
export function pageMetadata(input: { title: string; description: string; path: string; keywords?: string[]; type?: 'website' | 'article'; published?: string; updated?: string }): Metadata {
  const { title, description, path } = input;
  const url = absolute(path);
  const image = { url: '/opengraph-image', width: 1200, height: 630, alt: 'SABERO AI, agente de ventas con IA para WhatsApp' };
  return {
    title,
    description,
    keywords: input.keywords,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} | ${siteName}`,
      description,
      url,
      siteName: 'SABERO AI Sales Engine',
      locale: 'es_LA',
      images: [image],
      ...(input.type === 'article' ? { type: 'article', publishedTime: input.published, modifiedTime: input.updated } : { type: 'website' }),
    },
    twitter: { card: 'summary_large_image', title: `${title} | ${siteName}`, description, images: [image.url] },
  };
}

/** JSON-LD graphs. Only facts that appear on the page; no ratings or reviews. */
export function siteGraph() {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      organization,
      { '@type': 'WebSite', '@id': `${siteUrl}/#website`, url: siteUrl, name: 'SABERO AI Sales Engine', inLanguage: 'es-419', publisher: { '@id': `${siteUrl}/#organization` } },
    ],
  };
}

export function softwareGraph(plans: PublicPlan[]) {
  const paid = plans.filter(plan => plan.price > 0);
  const prices = paid.map(plan => plan.price);
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'SABERO AI Sales Engine',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    description: pages.home.description,
    url: siteUrl,
    inLanguage: 'es-419',
    areaServed: countries.map(name => ({ '@type': 'Country', name })),
    publisher: { '@id': `${siteUrl}/#organization` },
    ...(paid.length ? {
      offers: {
        '@type': 'AggregateOffer',
        priceCurrency: 'USD',
        lowPrice: Math.min(...prices),
        highPrice: Math.max(...prices),
        offerCount: paid.length,
        offers: paid.map(plan => ({ '@type': 'Offer', name: `Plan ${plan.name}`, price: plan.price, priceCurrency: 'USD', url: `${siteUrl}/planes` })),
      },
    } : {}),
  };
}

export function faqGraph(items: { q: string; a: string }[] = faq) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(item => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
  };
}

export function breadcrumbGraph(trail: { name: string; path: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({ '@type': 'ListItem', position: index + 1, name: item.name, item: absolute(item.path) })),
  };
}

export function webPageGraph(input: { title: string; description: string; path: string; article?: { published: string; updated: string } }) {
  const url = absolute(input.path);
  if (input.article) {
    return {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: input.title,
      description: input.description,
      url,
      mainEntityOfPage: url,
      inLanguage: 'es-419',
      datePublished: input.article.published,
      dateModified: input.article.updated,
      author: { '@id': `${siteUrl}/#organization` },
      publisher: { '@id': `${siteUrl}/#organization` },
      image: `${siteUrl}/opengraph-image`,
    };
  }
  return {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: input.title,
    description: input.description,
    url,
    inLanguage: 'es-419',
    isPartOf: { '@id': `${siteUrl}/#website` },
    publisher: { '@id': `${siteUrl}/#organization` },
  };
}

/** Serialises JSON-LD safely for inline <script> tags. */
export function jsonLd(value: unknown) {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
