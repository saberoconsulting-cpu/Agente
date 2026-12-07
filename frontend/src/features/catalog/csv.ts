/** Minimal CSV reader for spreadsheets exported from Excel or Google Sheets (comma, semicolon or tab; quoted cells). */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, '');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = [';', '\t', ','].map(d => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (char === '"') quoted = false;
      else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === delimiter) { row.push(cell); cell = ''; }
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some(value => value.trim())) rows.push(row);
  return rows;
}

const ALIASES: Record<string, string> = {
  nombre: 'name', producto: 'name', plato: 'name', name: 'name',
  precio: 'price', price: 'price',
  stock: 'stock', inventario: 'stock', cantidad: 'stock',
  variantes: 'variants', opciones: 'variants', tallas: 'variants', variants: 'variants',
  palabrasclave: 'keywords', keywords: 'keywords', etiquetas: 'keywords',
  codigo: 'sku', sku: 'sku',
  descripcion: 'description', description: 'description',
  moneda: 'currency', currency: 'currency',
};

const plain = (value: string) => value.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]/g, '');

export type CsvField = { key: string; label: string };

/** Converts CSV rows (first row = headers) into the objects the catalog import expects. Extra columns named like the business-type fields become its details. */
export function productsFromCsv(input: string, typeFields: CsvField[] = []) {
  const [header, ...body] = parseCsv(input);
  if (!header) return { rows: [], missing: ['nombre', 'precio'] };
  const extra = new Map(typeFields.flatMap(field => [[plain(field.label), field.key], [plain(field.key), field.key]] as const));
  const fields = header.map(name => ALIASES[plain(name)] || '');
  const detail = header.map(name => (ALIASES[plain(name)] ? '' : extra.get(plain(name)) || ''));
  const missing = ['name', 'price'].filter(field => !fields.includes(field)).map(field => (field === 'name' ? 'nombre' : 'precio'));
  const rows = body.map(cells => {
    const row: Record<string, unknown> = Object.fromEntries(fields.flatMap((field, index) => (field ? [[field, (cells[index] ?? '').trim()]] : [])));
    const attributes = Object.fromEntries(detail.flatMap((key, index) => (key && (cells[index] ?? '').trim() ? [[key, (cells[index] ?? '').trim()]] : [])));
    if (Object.keys(attributes).length) row.attributes = attributes;
    return row;
  });
  return { rows, missing };
}

/** Example file for the business type: the common columns plus that type's own details. */
export function csvTemplate(typeFields: CsvField[], currency: string) {
  const example: Record<string, string> = { category: 'Ejemplo', sizes: 'S, M, L', colors: 'rojo, negro', material: 'algodón', audience: 'mujer', portion: 'personal', ingredients: 'ingredientes', allergens: '', prep_time: '20 minutos', brand: 'Marca', model: 'Modelo', specs: '128 GB', warranty: '12 meses', presentation: '250 ml', color: 'rosado' };
  const head = ['codigo', 'nombre', 'precio', 'stock', 'moneda', ...typeFields.map(field => field.label)];
  const row = ['P001', 'Producto de ejemplo', '45.00', '8', currency, ...typeFields.map(field => example[field.key] ?? '')];
  return [head.join(';'), row.join(';')].join(String.fromCharCode(10)) + String.fromCharCode(10);
}
