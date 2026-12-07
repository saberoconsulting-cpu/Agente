import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import axios from 'axios';
import { DatabaseService } from '../database/database.service';
import { VISION_PLANS, VisionService } from '../ai-providers/vision.service';
import { PhotoStorageService } from './photo-storage.service';
import { CATALOG_TYPES, COUNTRIES, cleanAttributes, countryByCode, describeAttributes, typeById } from './catalog-types';

export type Product = {
  id: string; sku: string | null; name: string; description: string | null; price: number; currency: string;
  stock: number | null; variants: string | null; keywords: string | null; active: boolean; image_url: string | null;
  attributes?: Record<string, string> | null; details?: string;
};
export type ProductInput = Partial<Omit<Product, 'id' | 'image_url'>>;

export const MAX_PRODUCTS = 2000;
export const MAX_IMPORT = 500;

// Words that never identify a product, including the boilerplate around an automatic image description.
const STOP = new Set(['para', 'con', 'una', 'uno', 'unos', 'unas', 'los', 'las', 'del', 'que', 'por', 'como', 'esta', 'este', 'esto', 'estos',
  'hola', 'quiero', 'quisiera', 'busco', 'tiene', 'tienen', 'hay', 'precio', 'cuesta', 'cuanto', 'cuánto', 'favor', 'gracias',
  'imagen', 'enviada', 'cliente', 'descripcion', 'automatica', 'instrucciones', 'mensaje', 'foto', 'parece', 'pedir', 'visible', 'texto',
  'colores', 'cantidades', 'producto', 'tema', 'sobre', 'sus', 'mas', 'muy', 'pero', 'sin', 'son', 'ese', 'esa']);

const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Search terms from a customer message: plain words, singular and without the gender vowel (rojo/roja → roj). */
export function searchTerms(text: string): string[] {
  const terms = new Set<string>();
  for (const word of plain(text).split(/[^a-z0-9]+/)) {
    if (word.length < 3 || STOP.has(word)) continue;
    let stem = word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word;
    if (stem.length >= 4 && /[aeo]$/.test(stem)) stem = stem.slice(0, -1);
    if (stem.length >= 3) terms.add(stem);
    if (terms.size >= 12) break;
  }
  return [...terms];
}

/** Catalog lines for the agent prompt. Prices and stock come only from the company's own catalog. */
export function catalogPrompt(products: Pick<Product, 'name' | 'sku' | 'price' | 'currency' | 'stock' | 'variants' | 'description' | 'details'>[]): string {
  const rules = 'Usa solo los precios y la disponibilidad de esta lista; nunca los inventes. Si el producto de la foto o del mensaje no aparece, di que lo confirmarás con el equipo. Para cerrar la venta pide variante, cantidad y datos de entrega o pago, sin dar por hecho un pago o un envío que no esté confirmado.';
  if (!products.length) return `Catálogo de productos: no hay coincidencias con este mensaje. ${rules}`;
  const lines = products.map(item => {
    const stock = item.stock === null ? 'disponible' : item.stock <= 0 ? 'AGOTADO' : `${item.stock} en stock`;
    return `- ${item.name}${item.sku ? ` (código ${item.sku})` : ''}: ${item.currency} ${Number(item.price).toFixed(2)} · ${stock}${item.variants ? ` · opciones: ${item.variants}` : ''}${item.details ? ` · ${item.details}` : ''}${item.description ? ` · ${item.description}` : ''}`;
  });
  return `Productos del catálogo relacionados con el mensaje (precios e inventario reales de esta empresa):\n${lines.join('\n')}\n${rules}`;
}

function text(value: unknown, max: number, label: string, required = false): string | null {
  if (value === undefined || value === null || value === '') {
    if (required) throw new BadRequestException(`Escribe ${label}.`);
    return null;
  }
  if (typeof value !== 'string') throw new BadRequestException(`Revisa ${label}.`);
  const clean = value.trim().replace(/\s+/g, ' ');
  if (required && !clean) throw new BadRequestException(`Escribe ${label}.`);
  if (clean.length > max) throw new BadRequestException(`${label[0].toUpperCase()}${label.slice(1)} es muy largo (máximo ${max} caracteres).`);
  return clean || null;
}

/** Validates one product coming from the form or from an imported file. Accepts numbers written as text. */
export function cleanProduct(input: Record<string, unknown>, typeId?: string): Required<Omit<ProductInput, 'attributes' | 'details'>> & { attributes: Record<string, string> } {
  const price = typeof input.price === 'string' ? Number(input.price.replace(',', '.')) : input.price;
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 1_000_000_000) throw new BadRequestException('Escribe un precio válido.');
  const rawStock = typeof input.stock === 'string' ? (input.stock.trim() === '' ? null : Number(input.stock)) : input.stock;
  if (rawStock !== null && rawStock !== undefined && (typeof rawStock !== 'number' || !Number.isInteger(rawStock) || rawStock < 0 || rawStock > 1_000_000)) throw new BadRequestException('El stock debe ser un número entero, o déjalo vacío si no llevas inventario.');
  const currency = String(input.currency || 'USD').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) throw new BadRequestException('La moneda debe tener 3 letras, por ejemplo USD o PEN.');
  return {
    name: text(input.name, 120, 'el nombre del producto', true)!,
    sku: text(input.sku, 60, 'el código'),
    description: text(input.description, 500, 'la descripción'),
    price: Math.round(price * 100) / 100,
    currency,
    stock: rawStock === undefined ? null : rawStock,
    variants: text(input.variants, 300, 'las opciones'),
    keywords: text(input.keywords, 300, 'las palabras clave'),
    active: input.active === false || input.active === 'false' ? false : true,
    attributes: cleanAttributes(typeId, input.attributes),
  };
}

const COLUMNS = 'id, sku, name, description, price::float8 as price, currency, stock, variants, keywords, active, image_url, attributes';

type PhotoBody = { image_url?: unknown; image_public_id?: unknown; remove_image?: unknown };

@Injectable()
export class CatalogService {
  private readonly ready = new Set<string>();
  constructor(private readonly db: DatabaseService, private readonly photos: PhotoStorageService, private readonly vision: VisionService) {}

  private async ensureTables(companyId: string) {
    if (this.ready.has(companyId)) return;
    await this.db.query(`create table if not exists catalog_products(
      id uuid primary key default gen_random_uuid(), company_id text not null, sku text, name text not null, description text,
      price numeric(14,2) not null default 0, currency text not null default 'USD', stock integer, variants text, keywords text,
      active boolean not null default true, created_at timestamptz not null default now(), updated_at timestamptz not null default now())`);
    await this.db.query(`create table if not exists catalog_settings(company_id text primary key, business_type text not null default 'general', country text not null default 'US', updated_at timestamptz not null default now())`);
    await this.db.query('alter table catalog_products add column if not exists attributes jsonb');
    for (const column of ['image_url', 'image_public_id', 'image_description']) await this.db.query(`alter table catalog_products add column if not exists ${column} text`);
    await this.db.query('create unique index if not exists catalog_products_sku on catalog_products(company_id, lower(sku)) where sku is not null');
    await this.db.query('create index if not exists catalog_products_company on catalog_products(company_id, name)');
    this.ready.add(companyId);
  }

  /** Photos allowed by the plan and how many products already use one. */
  private async photoUsage(companyId: string) {
    const { plan } = await this.vision.planPeriod(companyId);
    const used = await this.db.query<{ total: number }>('select count(*)::int as total from catalog_products where company_id=$1 and image_url is not null', [companyId]);
    return { enabled: this.photos.enabled, used: used.rows[0].total, limit: VISION_PLANS[plan].catalogPhotos };
  }

  async settings(companyId: string) {
    await this.ensureTables(companyId);
    const result = await this.db.query<{ business_type: string; country: string }>('select business_type, country from catalog_settings where company_id=$1', [companyId]);
    const row = result.rows[0];
    const type = typeById(row?.business_type);
    const country = countryByCode(row?.country);
    return { configured: Boolean(row), business_type: type.id, country: country.code, currency: country.currency };
  }

  async saveSettings(companyId: string, body: { business_type?: unknown; country?: unknown }) {
    if (!CATALOG_TYPES.some(item => item.id === body.business_type)) throw new BadRequestException('Elige qué tipo de negocio tienes.');
    if (!COUNTRIES.some(item => item.code === body.country)) throw new BadRequestException('Elige tu país.');
    await this.ensureTables(companyId);
    await this.db.query(`insert into catalog_settings(company_id,business_type,country) values($1,$2,$3)
      on conflict(company_id) do update set business_type=excluded.business_type,country=excluded.country,updated_at=now()`, [companyId, body.business_type, body.country]);
    return this.settings(companyId);
  }

  async list(companyId: string) {
    await this.ensureTables(companyId);
    const result = await this.db.query<Product>(`select ${COLUMNS} from catalog_products where company_id=$1 order by name limit ${MAX_PRODUCTS}`, [companyId]);
    return { max_products: MAX_PRODUCTS, settings: await this.settings(companyId), types: CATALOG_TYPES, countries: COUNTRIES, photos: await this.photoUsage(companyId), items: await Promise.all(result.rows.map(row => this.show(row))) };
  }

  /** Stores an uploaded photo (only while the plan still has room) and returns the key to save with the product. */
  async uploadPhoto(companyId: string, file: { buffer: Buffer; mimetype: string } | undefined) {
    if (!file?.buffer) throw new BadRequestException('Elige una foto para subir.');
    await this.ensureTables(companyId);
    const usage = await this.photoUsage(companyId);
    if (usage.used >= usage.limit) throw new BadRequestException(`Llegaste al límite de ${usage.limit} fotos de tu plan. Elimina una foto o sube de plan.`);
    const key = await this.photos.put(companyId, file.buffer, file.mimetype);
    return { image_url: key, image_public_id: key };
  }

  /** Swaps the stored key for a link the browser can show. */
  private async show<T extends { image_url: string | null }>(row: T): Promise<T> {
    return { ...row, image_url: await this.photos.link(row.image_url) };
  }

  /** Validates a photo already stored for this company and reads it once so customer photos can be matched with text later. */
  private async preparePhoto(companyId: string, body: PhotoBody, replacing: boolean) {
    const key = body.image_public_id;
    if (!this.photos.isOwnKey(companyId, key) || body.image_url !== key) throw new BadRequestException('La foto no es válida. Súbela de nuevo.');
    if (!replacing) {
      const usage = await this.photoUsage(companyId);
      if (usage.used >= usage.limit) throw new BadRequestException(`Llegaste al límite de ${usage.limit} fotos de tu plan. Elimina una foto o sube de plan.`);
    }
    let description: string | null = null;
    try {
      const stored = await this.photos.read(key);
      description = await this.vision.describeProduct(stored.data, stored.mime);
    } catch { description = null; }
    return { url: key, publicId: key, description };
  }

  async create(companyId: string, body: Record<string, unknown>) {
    await this.ensureTables(companyId);
    const value = cleanProduct(body, (await this.settings(companyId)).business_type);
    const count = await this.db.query<{ total: number }>('select count(*)::int as total from catalog_products where company_id=$1', [companyId]);
    if (count.rows[0].total >= MAX_PRODUCTS) throw new BadRequestException(`Llegaste al máximo de ${MAX_PRODUCTS} productos.`);
    const photo = body.image_url ? await this.preparePhoto(companyId, body, false) : null;
    try {
      const result = await this.db.query<Product>(
        `insert into catalog_products(company_id,sku,name,description,price,currency,stock,variants,keywords,active,image_url,image_public_id,image_description,attributes)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::jsonb) returning ${COLUMNS}`,
        [companyId, value.sku, value.name, value.description, value.price, value.currency, value.stock, value.variants, value.keywords, value.active, photo?.url ?? null, photo?.publicId ?? null, photo?.description ?? null, JSON.stringify(value.attributes)]);
      return this.show(result.rows[0]);
    } catch (error) {
      await this.photos.destroy(photo?.publicId);
      throw this.duplicate(error);
    }
  }

  async update(companyId: string, id: string, body: Record<string, unknown>) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new NotFoundException('Producto no encontrado.');
    await this.ensureTables(companyId);
    const value = cleanProduct(body, (await this.settings(companyId)).business_type);
    const current = await this.db.query<{ image_url: string | null; image_public_id: string | null }>('select image_url, image_public_id from catalog_products where id=$1 and company_id=$2', [id, companyId]);
    if (!current.rows[0]) throw new NotFoundException('Producto no encontrado.');
    const old = current.rows[0];
    const replace = Boolean(body.image_url) && body.image_url !== old.image_url;
    const photo = replace ? await this.preparePhoto(companyId, body, Boolean(old.image_url)) : null;
    const remove = body.remove_image === true && !replace;
    try {
      const result = await this.db.query<Product>(
        `update catalog_products set sku=$3,name=$4,description=$5,price=$6,currency=$7,stock=$8,variants=$9,keywords=$10,active=$11,attributes=$17::jsonb,
           image_url=case when $12 then $13 when $14 then null else image_url end,
           image_public_id=case when $12 then $15 when $14 then null else image_public_id end,
           image_description=case when $12 then $16 when $14 then null else image_description end, updated_at=now()
         where id=$1 and company_id=$2 returning ${COLUMNS}`,
        [id, companyId, value.sku, value.name, value.description, value.price, value.currency, value.stock, value.variants, value.keywords, value.active,
          replace, photo?.url ?? null, remove, photo?.publicId ?? null, photo?.description ?? null, JSON.stringify(value.attributes)]);
      if ((replace || remove) && old.image_public_id) await this.photos.destroy(old.image_public_id);
      return this.show(result.rows[0]);
    } catch (error) {
      if (photo) await this.photos.destroy(photo.publicId);
      throw this.duplicate(error);
    }
  }

  async remove(companyId: string, id: string) {
    if (!/^[a-f0-9-]{36}$/i.test(id)) throw new NotFoundException('Producto no encontrado.');
    await this.ensureTables(companyId);
    const result = await this.db.query<{ image_public_id: string | null }>('delete from catalog_products where id=$1 and company_id=$2 returning image_public_id', [id, companyId]);
    if (!result.rows[0]) throw new NotFoundException('Producto no encontrado.');
    await this.photos.destroy(result.rows[0].image_public_id);
    return { removed: true };
  }

  /** Imports rows from a spreadsheet: a row with an existing code updates that product, any other row adds one. */
  async importRows(companyId: string, rows: unknown) {
    if (!Array.isArray(rows) || !rows.length) throw new BadRequestException('El archivo no tiene productos.');
    if (rows.length > MAX_IMPORT) throw new BadRequestException(`Importa hasta ${MAX_IMPORT} productos por vez.`);
    await this.ensureTables(companyId);
    const count = await this.db.query<{ total: number }>('select count(*)::int as total from catalog_products where company_id=$1', [companyId]);
    if (count.rows[0].total >= MAX_PRODUCTS) throw new BadRequestException(`Llegaste al máximo de ${MAX_PRODUCTS} productos.`);
    const type = (await this.settings(companyId)).business_type;
    let created = 0; let updated = 0;
    const errors: { row: number; message: string }[] = [];
    for (const [index, raw] of rows.entries()) {
      try {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new BadRequestException('Fila no válida.');
        const value = cleanProduct(raw as Record<string, unknown>, type);
        const result = await this.db.query<{ inserted: boolean }>(
          `insert into catalog_products(company_id,sku,name,description,price,currency,stock,variants,keywords,active,attributes) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb)
           on conflict(company_id, lower(sku)) where sku is not null do update set name=excluded.name,description=excluded.description,price=excluded.price,
             currency=excluded.currency,stock=excluded.stock,variants=excluded.variants,keywords=excluded.keywords,active=excluded.active,attributes=excluded.attributes,updated_at=now()
           returning (xmax = 0) as inserted`,
          [companyId, value.sku, value.name, value.description, value.price, value.currency, value.stock, value.variants, value.keywords, value.active, JSON.stringify(value.attributes)]);
        if (result.rows[0].inserted) {
          created++;
        } else updated++;
      } catch (error) {
        errors.push({ row: index + 2, message: error instanceof BadRequestException ? String(error.message) : 'No se pudo guardar esta fila.' });
      }
    }
    return { created, updated, errors: errors.slice(0, 50), failed: errors.length };
  }

  /** Products that match a customer message (or the automatic description of their photo), best match first. */
  async search(companyId: string, message: string, limit = 5) {
    const terms = searchTerms(message);
    if (!terms.length) return [];
    await this.ensureTables(companyId);
    const type = (await this.settings(companyId)).business_type;
    const result = await this.db.query<Product & { score: number }>(
      `select ${COLUMNS}, score from (
         select p.*, (select count(*) from unnest($2::text[]) t where position(t in p.norm) > 0)::int as score from (
           select *, translate(lower(name||' '||coalesce(description,'')||' '||coalesce(keywords,'')||' '||coalesce(variants,'')||' '||coalesce(sku,'')||' '||coalesce(image_description,'')||' '||coalesce(attributes::text,'')),
             'áéíóúüñ','aeiouun') as norm from catalog_products where company_id=$1 and active=true) p) ranked
       where score > 0 order by score desc, name limit $3`, [companyId, terms, limit]);
    return result.rows.map(row => ({ ...row, details: describeAttributes(type, row.attributes) }));
  }

  private duplicate(error: unknown) {
    if (error instanceof NotFoundException) return error;
    if (typeof error === 'object' && error && (error as { code?: string }).code === '23505') return new BadRequestException('Ya tienes un producto con ese código.');
    return error;
  }
}
