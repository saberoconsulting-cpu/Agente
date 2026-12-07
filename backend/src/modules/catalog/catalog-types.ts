/** What a business sells decides which details the catalog asks for, so the agent has what it needs to answer and close. */
export type CatalogField = { key: string; label: string; placeholder: string };
export type CatalogType = { id: string; label: string; hint: string; stockLabel: string; fields: CatalogField[] };

export const CATALOG_TYPES: CatalogType[] = [
  { id: 'moda', label: 'Moda y ropa', hint: 'Ropa, calzado, accesorios', stockLabel: 'Unidades disponibles', fields: [
    { key: 'category', label: 'Categoría', placeholder: 'Vestidos, jeans, zapatillas…' },
    { key: 'sizes', label: 'Tallas disponibles', placeholder: 'S, M, L o 36, 38, 40' },
    { key: 'colors', label: 'Colores disponibles', placeholder: 'Rojo, negro, beige' },
    { key: 'material', label: 'Material o tela', placeholder: 'Algodón, cuero, lino' },
    { key: 'audience', label: 'Para quién', placeholder: 'Mujer, hombre, niña, unisex' },
  ] },
  { id: 'comida', label: 'Restaurante y comida', hint: 'Menú, platos, bebidas, postres', stockLabel: 'Porciones disponibles hoy', fields: [
    { key: 'category', label: 'Categoría del menú', placeholder: 'Entrada, plato de fondo, bebida, postre' },
    { key: 'portion', label: 'Porción o tamaño', placeholder: 'Personal, para 2, 500 ml' },
    { key: 'ingredients', label: 'Ingredientes principales', placeholder: 'Pollo, arroz, ají amarillo' },
    { key: 'allergens', label: 'Alérgenos', placeholder: 'Gluten, lácteos, frutos secos' },
    { key: 'prep_time', label: 'Tiempo de preparación', placeholder: '20 minutos' },
  ] },
  { id: 'tecnologia', label: 'Tecnología y electrónica', hint: 'Celulares, equipos, accesorios', stockLabel: 'Unidades en stock', fields: [
    { key: 'category', label: 'Categoría', placeholder: 'Celulares, audífonos, laptops' },
    { key: 'brand', label: 'Marca', placeholder: 'Samsung, Apple, Xiaomi' },
    { key: 'model', label: 'Modelo', placeholder: 'Galaxy A55' },
    { key: 'specs', label: 'Especificaciones', placeholder: '128 GB, 8 GB RAM, pantalla 6.6"' },
    { key: 'warranty', label: 'Garantía', placeholder: '12 meses' },
  ] },
  { id: 'general', label: 'Otro tipo de producto', hint: 'Belleza, hogar, mascotas, regalos…', stockLabel: 'Unidades en stock', fields: [
    { key: 'category', label: 'Categoría', placeholder: 'Cremas, decoración, juguetes' },
    { key: 'brand', label: 'Marca', placeholder: 'Marca del producto' },
    { key: 'presentation', label: 'Presentación o tamaño', placeholder: '250 ml, caja x 6' },
    { key: 'color', label: 'Color o variante', placeholder: 'Rosado, lavanda' },
  ] },
];

export const DEFAULT_TYPE = 'general';
export const typeById = (id: unknown) => CATALOG_TYPES.find(item => item.id === id) || CATALOG_TYPES.find(item => item.id === DEFAULT_TYPE)!;

/** Latin America (plus the US): the usual currency of each country, so a business picks its country once. */
export const COUNTRIES = [
  { code: 'AR', name: 'Argentina', currency: 'ARS' }, { code: 'BO', name: 'Bolivia', currency: 'BOB' }, { code: 'BR', name: 'Brasil', currency: 'BRL' },
  { code: 'CL', name: 'Chile', currency: 'CLP' }, { code: 'CO', name: 'Colombia', currency: 'COP' }, { code: 'CR', name: 'Costa Rica', currency: 'CRC' },
  { code: 'CU', name: 'Cuba', currency: 'CUP' }, { code: 'DO', name: 'República Dominicana', currency: 'DOP' }, { code: 'EC', name: 'Ecuador', currency: 'USD' },
  { code: 'SV', name: 'El Salvador', currency: 'USD' }, { code: 'GT', name: 'Guatemala', currency: 'GTQ' }, { code: 'HN', name: 'Honduras', currency: 'HNL' },
  { code: 'MX', name: 'México', currency: 'MXN' }, { code: 'NI', name: 'Nicaragua', currency: 'NIO' }, { code: 'PA', name: 'Panamá', currency: 'USD' },
  { code: 'PY', name: 'Paraguay', currency: 'PYG' }, { code: 'PE', name: 'Perú', currency: 'PEN' }, { code: 'PR', name: 'Puerto Rico', currency: 'USD' },
  { code: 'UY', name: 'Uruguay', currency: 'UYU' }, { code: 'VE', name: 'Venezuela', currency: 'VES' }, { code: 'US', name: 'Estados Unidos / otro país', currency: 'USD' },
];
export const countryByCode = (code: unknown) => COUNTRIES.find(item => item.code === code) || COUNTRIES[COUNTRIES.length - 1];

/** Keeps only the details this business type asks for, trimmed and short. */
export function cleanAttributes(typeId: unknown, input: unknown): Record<string, string> {
  const result: Record<string, string> = {};
  if (!input || typeof input !== 'object' || Array.isArray(input)) return result;
  for (const field of typeById(typeId).fields) {
    const value = (input as Record<string, unknown>)[field.key];
    if (typeof value !== 'string') continue;
    const clean = value.trim().replace(/\s+/g, ' ').slice(0, 200);
    if (clean) result[field.key] = clean;
  }
  return result;
}

/** «Tallas: S, M · Colores: rojo» for the agent prompt and for searching. */
export function describeAttributes(typeId: unknown, attributes: unknown) {
  const values = cleanAttributes(typeId, attributes);
  return typeById(typeId).fields.filter(field => values[field.key]).map(field => `${field.label}: ${values[field.key]}`).join(' · ');
}
