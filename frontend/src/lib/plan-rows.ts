import type { PublicPlan } from '@/content/plans';

/** Plan rows as the platform stores them. Plain functions, so server and client code can both use them. */
export type PlanRow = {
  id: string; name: string; price: number; tagline: string; description: string; images: number; contacts: number; catalog_photos: number;
  audio_count: number; audio_minutes: number; audio_seconds: number; audio_enabled: boolean; audio_manual: boolean;
  support_title: string; support_detail: string; highlight: boolean; active: boolean; updated_at?: string;
};

/** Turns a plan saved by the administrator into what the cards and pages show. */
export function planFromRow(row: PlanRow): PublicPlan {
  const trial = row.id === 'trial';
  return {
    id: row.id, name: row.name, price: row.price, tagline: row.tagline, description: row.description,
    audios: row.audio_enabled && row.audio_count ? row.audio_count : undefined,
    images: trial ? `${row.images} imágenes durante tu prueba` : `${row.images} imágenes al mes`,
    imagesShort: trial ? `${row.images} imágenes en 7 días` : `${row.images} imágenes/mes`,
    contacts: trial ? `${row.contacts} contactos nuevos durante tu prueba` : `${row.contacts} contactos nuevos al mes`,
    contactsShort: trial ? `${row.contacts} contactos` : `${row.contacts} contactos/mes`,
    support: { title: row.support_title, detail: row.support_detail }, highlight: row.highlight, catalogPhotos: row.catalog_photos,
  };
}
