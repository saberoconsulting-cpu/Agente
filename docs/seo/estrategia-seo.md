# Estrategia SEO de SABERO AI

## Arquitectura
- Contenido de las páginas de búsqueda: `frontend/src/content/landing/` (`solutions`, `sectors`, `countries`, `guides`, `hubs`). Cada página es un objeto de datos; agregar una página = agregar un objeto.
- Afirmaciones del producto permitidas: `landing/facts.ts`. No se inventan cifras, clientes ni reseñas.
- Rutas: `/` y `/<solución>` (10), `/sectores/*`, `/paises/*`, `/guias/*` y sus índices (`/soluciones`, `/sectores`, `/paises`, `/guias`). Todas renderizadas en servidor (HTML completo para buscadores y asistentes de IA).
- Metadatos y JSON-LD: `content/seo.ts` (`pageMetadata`, `siteGraph`, `softwareGraph`, `faqGraph`, `breadcrumbGraph`, `webPageGraph`).
- Precios: se leen del backend en servidor (`lib/server-plans.ts`, regeneración cada 5 min); nunca se escriben a mano en títulos ni en datos estructurados.
- `sitemap.xml` (dinámico, fechas estables), `robots.txt`, `llms.txt`, imagen Open Graph (`/opengraph-image`).
- Rutas privadas (`/api/`, `/integrations/`) fuera del rastreo; el panel no tiene URLs públicas indexables.

## Palabras clave (sin volúmenes: no se inventan métricas)
Principal por página: agente de WhatsApp con IA, chatbot WhatsApp, agente de ventas IA, vendedor virtual, asistente virtual WhatsApp, CRM WhatsApp, automatización de ventas, inteligencia artificial para empresas, bot WhatsApp Business, agente comercial inteligente. Cada una tiene su propia página con H1, título y descripción únicos; los sectores y países cubren las búsquedas de cola larga.

## Después de publicar
1. Search Console: verificar el dominio y enviar `https://agente.saberoconsulting.com/sitemap.xml`; revisar "Páginas" y "Rendimiento" a las 2 y 4 semanas.
2. Inspeccionar con "Inspección de URL" la home y una página por grupo.
3. Analytics: agregar la etiqueta cuando se decida (requiere aviso de cookies en la política de privacidad).
4. Contenido nuevo: una guía por mes en `guides.ts`; actualizar `updated` solo cuando el contenido cambie de verdad.
5. Backlinks legítimos: directorios de empresas, alianza con Meta, casos reales con permiso del cliente.

## Reglas
Sin texto oculto, sin repetición forzada de palabras clave, sin contenido duplicado entre países o sectores, sin reseñas ni cifras inventadas.
