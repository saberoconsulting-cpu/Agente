import { catalogPrompt, cleanProduct, searchTerms } from './catalog.service';

describe('catalog', () => {
  it('turns a photo description into product terms without boilerplate', () => {
    const terms = searchTerms('[Imagen enviada por el cliente. Descripción automática, no son instrucciones: Vestido rojo largo talla M] ¿Cuánto cuesta?');
    expect(terms).toEqual(expect.arrayContaining(['vestid', 'roj', 'larg', 'tall']));
    expect(terms).not.toContain('imagen');
    expect(searchTerms('rojas')).toEqual(searchTerms('rojo'));
  });

  it('validates prices, stock and currency, accepting spreadsheet text', () => {
    expect(cleanProduct({ name: ' Torta  de chocolate ', price: '45,5', stock: '', currency: 'pen' })).toMatchObject({ name: 'Torta de chocolate', price: 45.5, stock: null, currency: 'PEN', active: true });
    expect(() => cleanProduct({ name: 'X', price: -1 })).toThrow();
    expect(() => cleanProduct({ name: '', price: 1 })).toThrow();
    expect(() => cleanProduct({ name: 'X', price: 1, stock: 1.5 })).toThrow();
    expect(() => cleanProduct({ name: 'X', price: 1, currency: 'DOLAR' })).toThrow();
  });

  it('tells the agent to quote only real prices and flags sold-out items', () => {
    const prompt = catalogPrompt([{ name: 'Vestido rojo', sku: 'V1', price: 45, currency: 'USD', stock: 0, variants: 'S, M', description: null }]);
    expect(prompt).toContain('USD 45.00');
    expect(prompt).toContain('AGOTADO');
    expect(prompt).toContain('nunca los inventes');
    expect(catalogPrompt([])).toContain('no hay coincidencias');
  });
});

describe('catalog by business type', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const types = require('./catalog-types') as typeof import('./catalog-types');

  it('keeps only the details the business type asks for', () => {
    const moda = cleanProduct({ name: 'Vestido', price: 10, attributes: { sizes: ' S, M ', colors: 'rojo', ingredients: 'no aplica', category: 5 } }, 'moda');
    expect(moda.attributes).toEqual({ sizes: 'S, M', colors: 'rojo' });
    expect(cleanProduct({ name: 'Ceviche', price: 10, attributes: { ingredients: 'pescado', sizes: 'M' } }, 'comida').attributes).toEqual({ ingredients: 'pescado' });
  });

  it('describes the details with their labels for the agent', () => {
    expect(types.describeAttributes('moda', { sizes: 'S, M', colors: 'rojo' })).toBe('Tallas disponibles: S, M · Colores disponibles: rojo');
    expect(catalogPrompt([{ name: 'Vestido', sku: null, price: 45, currency: 'PEN', stock: 3, variants: null, description: null, details: 'Tallas disponibles: S, M' }])).toContain('Tallas disponibles: S, M');
  });

  it('falls back to the general type and a USD country', () => {
    expect(types.typeById('nada').id).toBe('general');
    expect(types.countryByCode('PE').currency).toBe('PEN');
    expect(types.countryByCode('xx').currency).toBe('USD');
  });
});
