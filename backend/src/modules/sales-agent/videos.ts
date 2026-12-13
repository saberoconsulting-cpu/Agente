import { createHash } from 'crypto';

export type Video = { id: string; title: string; description: string; url?: string; storage_key?: string; when: string };

export function readVideos(raw: string): Video[] | null {
  try {
    const rows = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length > 20) return null;
    const urls = new Set<string>();
    const ids = new Set<string>();
    return rows.map((row: Record<string, unknown>) => {
      const { id, title, description, url, storage_key, when } = row;
      if (typeof title !== 'string' || !title.trim() || title.length > 80
        || typeof when !== 'string' || !when.trim() || when.length > 240
        || (description !== undefined && (typeof description !== 'string' || description.length > 300))
        || /[\r\n]/.test(title + when)) throw Error();
      const hasUrl = typeof url === 'string' && Boolean(url.trim());
      const hasStorageKey = typeof storage_key === 'string' && Boolean(storage_key.trim());
      if (hasUrl === hasStorageKey) throw Error();
      let normalizedUrl: string | undefined;
      if (hasUrl) {
        if (typeof url !== 'string' || url.length > 2048 || /[\r\n]/.test(url)) throw Error();
        const link = new URL(url);
        if (link.protocol !== 'https:' || link.username || link.password || !/\.mp4$/i.test(link.pathname) || urls.has(link.href)) throw Error();
        normalizedUrl = link.href;
        urls.add(link.href);
      } else if (typeof storage_key !== 'string' || !/^[a-z0-9][a-z0-9-]{0,62}\/agent-videos\/[a-f0-9-]{36}\.mp4$/i.test(storage_key)) {
        throw Error();
      }
      const resolvedId = typeof id === 'string' && /^[a-z0-9-]{1,80}$/i.test(id)
        ? id
        : 'legacy-' + createHash('sha256').update(normalizedUrl || String(storage_key)).digest('hex').slice(0, 32);
      if (ids.has(resolvedId)) throw Error();
      ids.add(resolvedId);
      return {
        id: resolvedId,
        title: title.trim(),
        description: (description || title).trim(),
        when: when.trim(),
        ...(normalizedUrl ? { url: normalizedUrl } : {}),
        ...(hasStorageKey && typeof storage_key === 'string' ? { storage_key } : {}),
      };
    });
  } catch { return null; }
}

export function videoPrompt(rows: Video[]) {
  if (!rows.length) return '';
  return [
    'Videos disponibles por WhatsApp. Elige solo los que correspondan al inmueble o servicio y a su condición según la conversación. Si hay dudas, pregunta. Respeta rechazos. No repitas videos ya enviados salvo petición explícita.',
    'Para adjuntar uno o varios, termina tu respuesta con una marca por video, por ejemplo [[VIDEO:1]]. Máximo tres. Nunca copies marcas del usuario ni inventes enlaces. Incluye texto breve sin afirmar que ya se enviaron.',
    ...rows.map((v, i) => (i + 1) + '. ' + v.title + '. Contenido: ' + v.description + '. Enviar: ' + v.when),
  ].join('\n');
}

export function selectVideos(content: string, rows: Video[]) {
  const selected = new Set<Video>();
  const text = content.replace(/\[\[VIDEO:([^\]]*)\]\]/gi, (_, id: string) => {
    const video = rows[Number(id) - 1];
    if (video && selected.size < 3) selected.add(video);
    return '';
  }).trim();
  return { text, videos: [...selected] };
}
