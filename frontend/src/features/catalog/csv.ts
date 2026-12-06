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

/** Converts CSV rows (first row = headers) into the objects the catalog import expects. */
export function productsFromCsv(input: string) {
  const [header, ...body] = parseCsv(input);
  if (!header) return { rows: [], missing: ['nombre', 'precio'] };
  const fields = header.map(name => ALIASES[plain(name)] || '');
  const missing = ['name', 'price'].filter(field => !fields.includes(field)).map(field => (field === 'name' ? 'nombre' : 'precio'));
  const rows = body.map(cells => Object.fromEntries(fields.flatMap((field, index) => (field ? [[field, (cells[index] ?? '').trim()]] : []))));
  return { rows, missing };
}

export const CSV_TEMPLATE = 'codigo;nombre;precio;stock;variantes;palabras_clave;descripcion;moneda\nV001;Vestido rojo;45.00;8;S, M, L;vestido rojo largo fiesta;Vestido de fiesta largo;USD\nM010;Menú del día;12.50;;;almuerzo menu;Sopa, segundo y refresco;USD\n';
