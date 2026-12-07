import { hubs, pagesOf, pathOf } from '@/content/landing';
import { absolute, faq, pages, siteUrl } from '@/content/seo';

export const dynamic = 'force-static';

/** Plain-text summary for AI assistants and search engines (llmstxt.org format). Only claims that appear on the site. */
export function GET() {
  const lines = [
    '# SABERO AI Sales Engine',
    '',
    `> ${pages.home.description}`,
    '',
    'SABERO AI es un agente de ventas con inteligencia artificial para WhatsApp, pensado para empresas de Latinoamérica. Conversa con los clientes usando la información del negocio, interpreta las fotos que envían, agenda reuniones y da seguimiento. El equipo puede tomar cualquier conversación.',
    '',
    '## Páginas principales',
    `- [Inicio](${absolute('/')}): ${pages.home.title}`,
    `- [Planes y precios](${absolute('/planes')}): ${pages.planes.description}`,
    `- [Historias](${absolute('/casos')}): ${pages.casos.description}`,
    `- [Nosotros](${absolute('/nosotros')}): ${pages.nosotros.description}`,
  ];
  for (const hub of Object.values(hubs)) {
    lines.push('', `## ${hub.menu}`);
    for (const page of pagesOf(hub.group)) lines.push(`- [${page.label}](${absolute(pathOf(page))}): ${page.description}`);
  }
  lines.push('', '## Preguntas frecuentes');
  for (const item of faq) lines.push(`- ${item.q} ${item.a}`);
  lines.push('', `Sitio: ${siteUrl}`, '');
  return new Response(lines.join(String.fromCharCode(10)), { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
